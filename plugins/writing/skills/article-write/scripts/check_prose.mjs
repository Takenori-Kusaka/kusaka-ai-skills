#!/usr/bin/env node
// 記事の本文(Markdown)を、references/prose-standard.md の決まりのうち、機械で確かめられるものに照らす。
// 標準のモジュールだけで動く。
//
//   node check_prose.mjs <file.md> [...]          指摘があれば終了コード 1
//   node check_prose.mjs --json <file.md>         結果を JSON で出す
//   node check_prose.mjs --only L1,L3 <file.md>   決まりを絞る
//   node check_prose.mjs --type 手順 <file.md>    文書の型ごとの決まりも見る(手順、解説)
//
// 決まり(番号は prose-standard.md の「検査」の欄と同じ):
//   P1 8 文以上の段落                         P2 1 文だけの段落が半分を超える
//   L1 文で終わる項目と終わらない項目が混ざる   L2 項目が 1 つの箇条書き   L3 2 文以上の項目
//   T1 3 文以上のセル                          T2 1 列の表
//   K1 同じ行き先へのリンクが 2 回以上          K2 リンクの文字が「こちら」「ここ」か URL
//   H1 見出しの頭の番号                        H2 見出しの段を飛ばす      H3 見出しの直後に下の段の見出し
//   D1 コードの字体の語を、表や図で、文での説明より先に使う
// 型ごとの決まり(--type を付けたとき):
//   手順 S1 番号つきの手順が無い   S2 冒頭に前提が無い   S3 出るはずの結果が無い   S4 見出しが問いや名詞(理由、根拠、背景)
//   解説 E1 番号つきの手順がある
//
// 見ないもの: frontmatter、コードのブロック、引用、:::で始まる囲み、HTML のコメント。

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SENTENCE_END = /[。！？!?]/g;
const P2_MIN_PARAGRAPHS = 6;

/** 文の数。かっこの中の句点は数えない */
export function sentences(text) {
  const flat = String(text).replace(/（[^（）]*）|\([^()]*\)|「[^「」]*」/g, '');
  return (flat.match(SENTENCE_END) || []).length;
}

function stripInline(text) {
  return String(text).replace(/`[^`]*`/g, 'x').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<https?:[^>]+>/g, 'x').replace(/\*\*/g, '');
}

/** Markdown を、検査に使う塊(見出し、段落、箇条書き、表)に分ける */
export function blocks(markdown) {
  const src = String(markdown).replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, (m) => m.replace(/[^\n]/g, ''));
  const lines = src.split('\n');
  const out = [];
  let fence = null;
  let box = false;
  let cur = null;
  const flush = () => { if (cur) { out.push(cur); cur = null; } };
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const n = i + 1;
    const f = /^\s*(`{3,}|~{3,})/.exec(raw);
    if (fence) { if (f && raw.trim().startsWith(fence)) fence = null; continue; }
    if (f) { flush(); fence = f[1]; out.push({ type: 'code', line: n, lang: raw.trim().slice(f[1].length).trim().toLowerCase() }); continue; }
    if (/^:::/.test(raw)) { flush(); box = !box && !/^:::\s*$/.test(raw); continue; }
    if (box || /^\s*>/.test(raw) || /^\s*<!--.*-->\s*$/.test(raw)) { flush(); continue; }
    if (!raw.trim()) { flush(); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(raw);
    if (h) { flush(); out.push({ type: 'heading', line: n, level: h[1].length, text: h[2].trim() }); continue; }
    if (/^\s*\|.*\|\s*$/.test(raw)) {
      if (!cur || cur.type !== 'table') { flush(); cur = { type: 'table', line: n, rows: [] }; }
      if (!/^\s*\|[\s:|-]+\|\s*$/.test(raw)) cur.rows.push(raw.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim()));
      continue;
    }
    const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(raw);
    if (li) {
      const depth = li[1].length;
      if (!cur || cur.type !== 'list') { flush(); cur = { type: 'list', line: n, items: [] }; }
      cur.items.push({ line: n, depth, text: li[3], num: /^\d/.test(li[2]) ? parseInt(li[2], 10) : null });
      continue;
    }
    if (cur && cur.type === 'list' && /^\s{2,}\S/.test(raw)) { cur.items[cur.items.length - 1].text += ` ${raw.trim()}`; continue; }
    if (!cur || cur.type !== 'para') { flush(); cur = { type: 'para', line: n, text: '' }; }
    cur.text += raw.trim();
  }
  flush();
  // 番号つきの手順の間にコードや短い文をはさんでも、番号が続いていれば 1 つの手順として見る
  const merged = [];
  let open = null;
  for (const b of out) {
    if (b.type === 'list' && b.items[0].num !== null) {
      const last = open ? open.items[open.items.length - 1].num : null;
      if (open && b.items[0].num === last + 1) { open.items.push(...b.items); continue; }
      open = b;
    } else if (b.type === 'heading') open = null;
    merged.push(b);
  }
  return merged;
}

function endsAsSentence(text) {
  return /[。！？!?]$/.test(stripInline(text).trim());
}

/** 指摘の一覧を返す。[{ rule, line, message }] */
export function check(markdown, { only = null, type = null } = {}) {
  const found = [];
  const add = (rule, line, message) => { if (!only || only.includes(rule)) found.push({ rule, line, message }); };
  const bs = blocks(markdown);

  const paras = bs.filter((b) => b.type === 'para');
  for (const p of paras) {
    const n = sentences(stripInline(p.text));
    if (n >= 8) add('P1', p.line, `段落が ${n} 文あります。7 文を超えたら分けます`);
  }
  // コード、箇条書き、表を導く 1 文と、URL だけの行は、段落に数えない(導入の文は、基準が求めている)
  const prose = paras.filter((p) => { const next = bs[bs.indexOf(p) + 1]; return !(next && ['code', 'list', 'table'].includes(next.type)) && !/^<?https?:\/\/\S+>?$/.test(p.text.trim()); });
  const single = prose.filter((p) => sentences(stripInline(p.text)) <= 1).length;
  if (prose.length >= P2_MIN_PARAGRAPHS && single * 2 > prose.length) add('P2', prose[0].line, `段落 ${prose.length} 個のうち ${single} 個が 1 文だけです。まとめて段落にするか、箇条書きにします`);

  for (const l of bs.filter((b) => b.type === 'list')) {
    const depths = [...new Set(l.items.map((i) => i.depth))];
    for (const d of depths) {
      // 同じ深さで、間に浅い項目をはさまない並びを 1 つの組として見る
      let group = [];
      const groups = [];
      for (const it of l.items) {
        if (it.depth === d) group.push(it);
        else if (it.depth < d && group.length) { groups.push(group); group = []; }
      }
      if (group.length) groups.push(group);
      for (const g of groups) {
        if (g.length === 1 && l.items.length === 1) add('L2', g[0].line, '項目が 1 つの箇条書きです。文にします');
        const ended = g.filter((it) => endsAsSentence(it.text)).length;
        if (ended && ended !== g.length) add('L1', g[0].line, `箇条書きの ${g.length} 項目のうち ${ended} 項目だけが、文で終わっています。形をそろえます`);
        for (const it of g) {
          // 番号つきの手順は、動作の後に結果や理由を続けてよい(GS procedures)。文章になった項目を見るのは、箇条書きだけ
          if (it.num !== null) continue;
          const body = stripInline(it.text);
          const n = sentences(body) + (endsAsSentence(it.text) ? 0 : (body.trim() ? 1 : 0));
          if (n >= 2 && !/^[^。]{1,40}[:：]\s*\S/.test(body)) add('L3', it.line, `箇条書きの項目が ${n} 文あります。段落にするか、「語: 説明」の形に直します`);
        }
      }
    }
  }

  for (const t of bs.filter((b) => b.type === 'table')) {
    if (t.rows.length && t.rows[0].length === 1) add('T2', t.line, '1 列の表です。箇条書きにします');
    t.rows.slice(1).forEach((row, i) => row.forEach((cell) => {
      const body = stripInline(cell);
      const n = sentences(body) + (/[。！？!?]$/.test(body.trim()) || !body.trim() ? 0 : 1);
      if (n >= 3) add('T1', t.line + i + 2, `表のセルが ${n} 文あります。2 文を超えるなら、別の形にします`);
    }));
  }

  const body = String(markdown).replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, (m) => m.replace(/[^\n]/g, '')).replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, (m) => m.replace(/[^\n]/g, ''));
  const seen = new Map();
  const linkRe = /(?<!!)\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)|<(https?:\/\/[^>\s]+)>/g;
  for (let m = linkRe.exec(body); m; m = linkRe.exec(body)) {
    const line = body.slice(0, m.index).split('\n').length;
    const url = (m[2] || m[3]).replace(/#.*$/, '').replace(/\/$/, '');
    if (seen.has(url)) add('K1', line, `同じ行き先へのリンクが 2 回目です(1 回目は ${seen.get(url)} 行目): ${url}`);
    else seen.set(url, line);
    if (m[2] && /^(こちら|ここ|これ|リンク|https?:\/\/\S+)$/.test(m[1].trim())) add('K2', line, `リンクの文字が「${m[1].trim()}」です。行き先の題か、短い説明にします`);
  }

  const heads = bs.filter((b) => b.type === 'heading');
  for (const h of heads) {
    if (/^(\d+[.．、)]|第\s*\d+\s*[章節]|[０-９]+[.．])/.test(h.text)) add('H1', h.line, `見出しの頭に番号があります: ${h.text}`);
  }
  for (let i = 1; i < heads.length; i += 1) {
    if (heads[i].level > heads[i - 1].level + 1) add('H2', heads[i].line, `見出しの段を飛ばしています(${heads[i - 1].level} 段の次に ${heads[i].level} 段)`);
  }
  for (let i = 0; i + 1 < bs.length; i += 1) {
    if (bs[i].type === 'heading' && bs[i + 1].type === 'heading' && bs[i + 1].level > bs[i].level && bs[i].level >= 2) add('H3', bs[i + 1].line, `見出し「${bs[i].text}」の直後に、下の段の見出しがあります。短い導入を書きます`);
  }
  // D1 コードの字体の語が、表や図に先に出て、文での説明が後に来る
  const raw = String(markdown).replace(/\r\n/g, '\n').split('\n');
  const firstProse = new Map();
  for (const p of paras) for (const m of p.text.matchAll(/`([^`]+)`/g)) if (!firstProse.has(m[1])) firstProse.set(m[1], p.line);
  const reported = new Set();
  for (const t of bs.filter((b) => b.type === 'table')) {
    for (let i = t.line; i < raw.length && /^\s*\|/.test(raw[i - 1] || '|'); i += 1) {
      for (const m of (raw[i - 1] || '').matchAll(/`([A-Za-z][\w.-]*(?: [a-z]+)?)`/g)) {
        const term = m[1];
        const at = firstProse.get(term);
        if (!reported.has(term) && at !== undefined && at > i && /^[a-z][a-z0-9-]{2,}( [a-z]+)?$/.test(term)) { reported.add(term); add('D1', i, `「${term}」を、文で説明する(${at} 行目)より先に、表で使っています。最初に出る所で説明します`); }
      }
    }
  }

  if (type === '手順') {
    const steps = bs.filter((b) => b.type === 'list' && b.items[0].num !== null && b.items.length >= 2);
    if (!steps.length) add('S1', 1, '手順の型ですが、番号つきの手順がありません。順番のある動作は、番号つきで書きます');
    const firstHead = heads.length ? heads[0].line : Infinity;
    const lead = paras.filter((p) => p.line < firstHead).map((p) => p.text).join('');
    if (!/前提|要るもの|必要なもの|用意/.test(lead)) add('S2', 1, '冒頭に、前提(読み手が先に用意するもの、前提にする知識)がありません。前提は、手順の前に書きます');
    const hasResult = bs.some((b) => b.type === 'code' && ['text', 'console', 'output', 'log', 'plaintext'].includes(b.lang));
    if (!hasResult) add('S3', 1, '出るはずの結果を示すブロック(text、console など)がありません。読み手が、うまくいったかを確かめられるようにします');
    for (const h of heads) if (/^(なぜ|どうして)|[かの]？?$|？$|(理由|根拠|背景|経緯|について)$/.test(h.text)) add('S4', h.line, `手順の型に、解説の形の見出しがあります: ${h.text}。解説は別の文書に置いてリンクするか、見出しを動作で書きます`);
  }
  if (type === '解説') {
    for (const l of bs.filter((b) => b.type === 'list' && b.items[0].num !== null && b.items.length >= 3)) add('E1', l.line, '解説の型に、番号つきの手順があります。手順は別の文書に置いてリンクします');
  }
  return found.sort((a, b) => a.line - b.line);
}

function main(argv) {
  const json = argv.includes('--json');
  const oi = argv.indexOf('--only');
  const only = oi >= 0 ? argv[oi + 1].split(',') : null;
  const ti = argv.indexOf('--type');
  const type = ti >= 0 ? argv[ti + 1] : null;
  const files = argv.filter((a, i) => !a.startsWith('--') && !(oi >= 0 && i === oi + 1) && !(ti >= 0 && i === ti + 1));
  if (!files.length) { console.error('使い方: node check_prose.mjs [--json] [--only L1,L3] [--type 手順|解説] <file.md> [...]'); return 2; }
  const result = {};
  let total = 0;
  for (const f of files) {
    const found = check(fs.readFileSync(f, 'utf8'), { only, type });
    result[f] = found;
    total += found.length;
    if (!json) for (const x of found) console.log(`${f}:${x.line} [${x.rule}] ${x.message}`);
  }
  if (json) console.log(JSON.stringify(result, null, 2));
  else console.log(`prose: ${total} 件`);
  return total ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
