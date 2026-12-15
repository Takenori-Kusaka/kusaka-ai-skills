#!/usr/bin/env node
// 選んだスキルを、利用する側のリポジトリの .claude/skills/ に写し、manifest.json に記録する。Node の標準の機能だけで動く。
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HELP = `使い方:
  node scripts/skills-sync.mjs --list
  node scripts/skills-sync.mjs --target <利用する側のリポジトリ> <スキルの名前> [<スキルの名前> ...]
  node scripts/skills-sync.mjs --target <利用する側のリポジトリ> --check

  --list    このリポジトリのスキルの名前を、プラグインごとに出す
  --target  写す先のリポジトリ。<target>/.claude/skills/<名前>/ に写し、<target>/.claude/skills/manifest.json に記録する
  --check   写しと manifest.json を比べる。ずれ(変えられたファイル、消えたファイル、足されたファイル)があれば、終了コード 1

manifest.json には、このリポジトリのコミット、スキルごと・ファイルごとの sha256 を書く。
写すたびに、そのスキルの写しを、いったん消してから写す。写しを、利用する側で直さない。`;

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIPPED = new Set(['__pycache__', 'node_modules', '.DS_Store']);

function findSkills() {
  const found = new Map();
  const pluginsDir = join(repoRoot, 'plugins');
  for (const plugin of readdirSync(pluginsDir).sort()) {
    const skillsDir = join(pluginsDir, plugin, 'skills');
    if (!existsSync(skillsDir)) continue;
    for (const name of readdirSync(skillsDir).sort()) {
      if (existsSync(join(skillsDir, name, 'SKILL.md'))) found.set(name, { plugin, dir: join(skillsDir, name) });
    }
  }
  return found;
}

function filesUnder(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    if (SKIPPED.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...filesUnder(full, base));
    else out.push(relative(base, full).split(sep).join('/'));
  }
  return out;
}

function hashesOf(dir) {
  const hashes = {};
  for (const file of filesUnder(dir)) hashes[file] = createHash('sha256').update(readFileSync(join(dir, file))).digest('hex');
  return hashes;
}

function sourceCommit() {
  try {
    const commit = execFileSync('git', ['-C', repoRoot, 'rev-parse', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const dirty = execFileSync('git', ['-C', repoRoot, 'status', '--porcelain', '--', 'plugins']).toString().trim() !== '';
    return { commit, uncommittedChanges: dirty };
  } catch {
    return { commit: null, uncommittedChanges: true };
  }
}

function fail(message) {
  console.error(message);
  process.exit(2);
}

const args = process.argv.slice(2);
if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
  console.log(HELP);
  process.exit(0);
}
const skills = findSkills();
if (args.includes('--list')) {
  for (const [name, { plugin }] of skills) console.log(`${plugin}\t${name}`);
  process.exit(0);
}
const targetAt = args.indexOf('--target');
if (targetAt < 0 || !args[targetAt + 1]) fail('--target <利用する側のリポジトリ> が要る');
const target = resolve(args[targetAt + 1]);
if (!existsSync(target)) fail(`フォルダが無い: ${target}`);
const skillsDir = join(target, '.claude', 'skills');
const manifestPath = join(skillsDir, 'manifest.json');
const names = args.filter((arg, i) => i !== targetAt && i !== targetAt + 1 && !arg.startsWith('--'));

if (args.includes('--check')) {
  if (!existsSync(manifestPath)) fail(`manifest.json が無い: ${manifestPath}`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const problems = [];
  for (const [name, recorded] of Object.entries(manifest.skills)) {
    const dir = join(skillsDir, name);
    if (!existsSync(dir)) {
      problems.push(`${name}: 写しのフォルダが無い`);
      continue;
    }
    const actual = hashesOf(dir);
    for (const [file, hash] of Object.entries(recorded.files)) {
      if (!(file in actual)) problems.push(`${name}/${file}: 消えている`);
      else if (actual[file] !== hash) problems.push(`${name}/${file}: 中身が、記録と違う`);
    }
    for (const file of Object.keys(actual)) if (!(file in recorded.files)) problems.push(`${name}/${file}: 記録に無いファイル`);
  }
  if (problems.length > 0) {
    problems.forEach((line) => console.log(`ずれ: ${line}`));
    console.log(`ずれ ${problems.length} 件。直しは、スキルの元のリポジトリで行い、写し直す`);
    process.exit(1);
  }
  console.log(`ずれなし(スキル ${Object.keys(manifest.skills).length} 個。元のコミット: ${manifest.source.commit ?? 'なし'})`);
  process.exit(0);
}

if (names.length === 0) fail('写すスキルの名前が要る(--list で一覧が出る)');
const unknown = names.filter((name) => !skills.has(name));
if (unknown.length > 0) fail(`このリポジトリに無いスキル: ${unknown.join('、')}`);
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { skills: {} };
const source = sourceCommit();
manifest.source = { name: 'kusaka-ai-skills', ...source };
for (const name of names) {
  const { plugin, dir } = skills.get(name);
  const dest = join(skillsDir, name);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  cpSync(dir, dest, { recursive: true, filter: (path) => !SKIPPED.has(path.split(sep).pop()) });
  manifest.skills[name] = { plugin, commit: source.commit, uncommittedChanges: source.uncommittedChanges, files: hashesOf(dest) };
  console.log(`写した: ${name}(${Object.keys(manifest.skills[name].files).length} ファイル)`);
}
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`記録した: ${manifestPath}`);
if (source.uncommittedChanges) console.log('注意: 元のリポジトリに、コミットしていない変更がある。記録のコミットと、写した中身が、合わないことがある');
