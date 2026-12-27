#!/usr/bin/env node
// 全スキルが docs/design-policy.md に合っているかを検査する。Node の標準の機能だけで動く。
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HELP = `使い方:
  node scripts/lint-skills.mjs [--plugin <プラグインの名前>]
  node scripts/lint-skills.mjs --record-rules <番号>   決まりのファイルの変更を、docs/rule-changes.md の記録と結びつける

検査すること(誤りが 1 件でもあれば、終了コード 1):
  - marketplace.json の plugins と、plugins/ のフォルダ、各 plugin.json の name が合う
  - SKILL.md の frontmatter の name が、フォルダの名前と同じで、小文字の英数字とハイフンだけ
  - description が 1〜1024 字
  - SKILL.md が 150 行まで
  - 方針の節(使う場面と、使わない場面 / 防ぐ失敗 / 入力 / 手順 / 確かめ方 / やってはいけないこと / 根拠の強さ)が、この順にある
  - 手順が、番号つきで 5〜12 個
  - 根拠の強さの節に、方針の語(経験 1 件 / 経験 複数 / 測定あり / 外部の根拠)のどれかがある
  - SKILL.md が指す scripts/、references/、assets/ のファイルがある
  - スキルのフォルダの中の文書とスクリプトに、入れないもの(端末のパス、メールアドレス、出来事を示す語)が無い

  --plugin  1 つのプラグインだけを検査する`;

const SECTIONS = ['使う場面と、使わない場面', '防ぐ失敗', '入力', '手順', '確かめ方', 'やってはいけないこと', '根拠の強さ'];
const EVIDENCE = ['経験 1 件', '経験 複数', '測定あり', '外部の根拠'];
const MAX_LINES = 150;
const FORBIDDEN = [
  ['端末のパス', /(?:\/(?:home|Users)\/|[A-Za-z]:\\Users\\)[A-Za-z0-9._-]+/],
  ['メールアドレス', /[A-Za-z0-9._%+-]+@(?!example\.)[A-Za-z0-9-]+\.[A-Za-z]{2,}/],
  ['出来事の数字', /\d+\s*(?:件の(?:指摘|食い違い|誤り)|回読ませ|行になり|本の(?:PR|変更の依頼))/],
  ['出来事を指す語', /元の案件|ある(?:小さな)?(?:仕事|案件|開発)で、?\s*\d|\d+\s*日間の(?:仕事|案件|開発)/],
  ['記録の番号', /(?:PR|Issue)\s?#\d|ADR-\d{3,4}/],
  ['元の仕事の役割の名前', /オーナー|スクラムマスター/],
];
const TEXT_FILE = /\.(md|py|sh|mjs|js|json|txt|ya?ml|drawio|css|html|ps1)$/;

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// 決まりのファイル(基準、検査、読み手への依頼文)。変えたら、docs/rule-changes.md に記録が要る(design-policy.md「決まりを足す・変えるとき」)
const RULE_FILE = /(?:references\/(?:[a-z-]*(?:standard|checks|rules|request|review|template|skeletons|factcheck|acceptance)[a-z-]*)\.md|scripts\/(?:check[_-]?[a-z_]*|compare_size|list_dropped)\.(?:mjs|py)|scripts\/policies\/[a-z-]+\.json)$/;
const RULE_LOCK = join(repoRoot, 'docs', 'rule-changes.lock.json');
const RULE_ITEMS = ['直したい欠陥', '守るもの', '守る決まり', '当てた結果', '持ち主が見たもの'];

function ruleHashes() {
  const out = {};
  for (const f of filesUnder(join(repoRoot, 'plugins'))) {
    const rel = relative(repoRoot, f).replaceAll('\\', '/');
    if (RULE_FILE.test(rel)) out[rel] = createHash('sha256').update(readFileSync(f, 'utf8').replace(/\r\n?/g, '\n')).digest('hex');
  }
  return out;
}

/** 記録の 1 件に欠けている項目。持ち主が見たものは、日付が要る */
function ruleRecordProblems(id) {
  const text = existsSync(join(repoRoot, 'docs', 'rule-changes.md')) ? readFileSync(join(repoRoot, 'docs', 'rule-changes.md'), 'utf8').replace(/\r\n?/g, '\n') : '';
  const part = text.split(/^## /m).find((x) => x.startsWith(`${id} `));
  if (!part) return [`docs/rule-changes.md に ${id} がありません`];
  const got = Object.fromEntries([...part.matchAll(/^- \*\*(.+?)[:：]\*\*\s*(.*)$/gm)].map((m) => [m[1], m[2].trim()]));
  const bad = RULE_ITEMS.filter((k) => !got[k] || got[k].length < 10 && k !== '持ち主が見たもの').map((k) => `${id}: 「${k}」がありません`);
  if (/^(無い|なし|無し)/.test(got['守るもの'] || '')) bad.push(`${id}: 「守るもの」に「無い」とは書けません`);
  if (!/\d{4}-\d{2}-\d{2}/.test(got['持ち主が見たもの'] || '')) bad.push(`${id}: 持ち主が、消えるものの一覧を見た日がありません`);
  return bad;
}
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(HELP);
  process.exit(0);
}
const only = args.includes('--plugin') ? args[args.indexOf('--plugin') + 1] : null;
const errors = [];
const report = (where, message) => errors.push(`${relative(repoRoot, where) || '.'}: ${message}`);

function filesUnder(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

function frontmatterOf(text) {
  const lines = text.split('\n');
  if (lines[0] !== '---') return null;
  const end = lines.indexOf('---', 1);
  if (end < 0) return null;
  const fields = {};
  for (const line of lines.slice(1, end)) {
    const found = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (found) fields[found[1]] = found[2].replace(/^["']|["']$/g, '');
  }
  return fields;
}

function lintSkill(dir, folderName) {
  const skillPath = join(dir, 'SKILL.md');
  if (!existsSync(skillPath)) return report(dir, 'SKILL.md が無い');
  // CRLF の作業ツリーでも読めるよう、改行を LF に揃えてから検査する。
  const text = readFileSync(skillPath, 'utf8').replace(/\r\n?/g, '\n');
  const lines = text.replace(/\n$/, '').split('\n');
  const fields = frontmatterOf(text);
  if (!fields) return report(skillPath, 'frontmatter が無い(1 行目が --- でない)');
  if (fields.name !== folderName) report(skillPath, `name「${fields.name}」が、フォルダの名前「${folderName}」と違う`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fields.name ?? '') || (fields.name ?? '').length > 64) report(skillPath, 'name は、小文字の英数字とハイフンで、64 字まで');
  const description = fields.description ?? '';
  if (description.length < 1 || description.length > 1024) report(skillPath, `description が ${description.length} 字(1〜1024 字にする)`);
  if (lines.length > MAX_LINES) report(skillPath, `${lines.length} 行ある(${MAX_LINES} 行まで)`);

  const headings = lines.map((line, i) => [line, i]).filter(([line]) => line.startsWith('## ')).map(([line, i]) => [line.slice(3).trim(), i]);
  const order = SECTIONS.map((name) => headings.findIndex(([title]) => title === name));
  SECTIONS.forEach((name, i) => order[i] < 0 && report(skillPath, `節「${name}」が無い`));
  if (order.every((at) => at >= 0) && order.some((at, i) => i > 0 && at < order[i - 1])) report(skillPath, `節の順が、方針と違う(${SECTIONS.join(' / ')})`);

  const body = (name) => {
    const at = headings.findIndex(([title]) => title === name);
    if (at < 0) return [];
    return lines.slice(headings[at][1] + 1, at + 1 < headings.length ? headings[at + 1][1] : lines.length);
  };
  const steps = body('手順').filter((line) => /^\d+\. /.test(line)).length;
  if (order[3] >= 0 && (steps < 5 || steps > 12)) report(skillPath, `手順が ${steps} 個(5〜12 個にする)`);
  if (order[6] >= 0 && !EVIDENCE.some((word) => body('根拠の強さ').join('\n').includes(word))) report(skillPath, `根拠の強さに、方針の語(${EVIDENCE.join(' / ')})が無い`);

  for (const [, path] of text.matchAll(/`((?:scripts|references|assets)\/[A-Za-z0-9._\/-]+)`/g)) {
    if (!existsSync(join(dir, path))) report(skillPath, `指しているファイルが無い: ${path}`);
  }
  for (const file of filesUnder(dir)) {
    if (!TEXT_FILE.test(file)) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (line.length > 5000) return;
      for (const [label, pattern] of FORBIDDEN) {
        const found = line.match(pattern);
        if (found) report(file, `${i + 1} 行: 入れないもの(${label}): ${found[0]}`);
      }
    });
  }
}

const marketplacePath = join(repoRoot, '.claude-plugin', 'marketplace.json');
const marketplace = JSON.parse(readFileSync(marketplacePath, 'utf8'));
for (const key of ['name', 'owner', 'plugins']) if (!marketplace[key]) report(marketplacePath, `${key} が無い`);
const listed = new Map((marketplace.plugins ?? []).map((entry) => [entry.name, entry.source]));
const pluginDirs = readdirSync(join(repoRoot, 'plugins')).filter((name) => statSync(join(repoRoot, 'plugins', name)).isDirectory());
for (const name of pluginDirs) if (!listed.has(name)) report(marketplacePath, `plugins/${name} が、plugins の一覧に無い`);
for (const [name, source] of listed) if (source !== `./plugins/${name}`) report(marketplacePath, `${name} の source が ./plugins/${name} でない`);

let skillCount = 0;
for (const plugin of pluginDirs.sort()) {
  if (only && plugin !== only) continue;
  const pluginDir = join(repoRoot, 'plugins', plugin);
  const manifestPath = join(pluginDir, '.claude-plugin', 'plugin.json');
  if (!existsSync(manifestPath)) report(pluginDir, '.claude-plugin/plugin.json が無い');
  else if (JSON.parse(readFileSync(manifestPath, 'utf8')).name !== plugin) report(manifestPath, `name が、フォルダの名前「${plugin}」と違う`);
  const skillsDir = join(pluginDir, 'skills');
  if (!existsSync(skillsDir)) continue;
  for (const skill of readdirSync(skillsDir).sort()) {
    if (!statSync(join(skillsDir, skill)).isDirectory()) continue;
    skillCount += 1;
    lintSkill(join(skillsDir, skill), skill);
  }
}

const recordId = args.includes('--record-rules') ? args[args.indexOf('--record-rules') + 1] : null;
if (recordId) {
  const bad = ruleRecordProblems(recordId);
  if (bad.length) { bad.forEach((b) => console.log(`誤り: ${b}`)); process.exit(1); }
  writeFileSync(RULE_LOCK, `${JSON.stringify({ record: recordId, files: ruleHashes() }, null, 2)}\n`);
  console.log(`記録した: ${recordId}`);
}
const lock = existsSync(RULE_LOCK) ? JSON.parse(readFileSync(RULE_LOCK, 'utf8')) : { files: {} };
const nowRules = ruleHashes();
const changedRules = [...new Set([...Object.keys(nowRules), ...Object.keys(lock.files)])].filter((f) => nowRules[f] !== lock.files[f]);
if (changedRules.length) report(RULE_LOCK, `記録の無い、決まりの変更が ${changedRules.length} 件ある(${changedRules.slice(0, 3).join('、')}${changedRules.length > 3 ? ' …' : ''})。docs/rule-changes.md に書き、--record-rules <番号> で記録する`);

errors.forEach((line) => console.log(`誤り: ${line}`));
console.log(`スキル ${skillCount} 個を検査した。誤り ${errors.length} 件`);
process.exit(errors.length > 0 ? 1 : 0);
