#!/usr/bin/env node
// 直す前の版にあって、直した後の版に無い数・表・コードを並べる。標準のモジュールだけで動く。
// 直しは、欠陥を減らすついでに、記事にしか無いもの(測った結果)も消す。何を失ったかを、直した人が見ないまま進まないようにする。
//
//   node list_dropped.mjs <前の版.md> <今の版.md>
//   node list_dropped.mjs --git <コミット> <今の版.md>          前の版を git から読む
//   node list_dropped.mjs --ok <承知.txt> <前の版.md> <今の版.md>  承知した値(1 行に 1 つ。「値<TAB>理由」)を除く
//   --json で結果を JSON にする。承知していない数が残れば、終了コード 1
//
// 見るもの: 単位つきの数、小数。表とコードのブロックは、減った数だけを知らせる(終了コードには入れない)。
// 見ないもの: 版の番号(1.2.3)、日付、見出し、節の番号、URL の中の数、frontmatter。「3 分 52 秒」は 1 つの値(232秒)として見る。

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const UNIT = '(?:%|％|秒|分|時間|日間|倍|件|本|個|回|字|行|枚|問|語|文書|ファイル|チャンク|パッケージ|トークン|円|ドル|[KMGT]i?B|ms|px|fps)';
const clean = (t) => String(t).replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '')
  .replace(/https?:\/\/[^\s)>\]]+/g, ' ').replace(/\b\d{4}[-/]\d{1,2}([-/]\d{1,2})?/g, ' ').replace(/\d{4}\s*年(\s*\d{1,2}\s*月)?(\s*\d{1,2}\s*日)?/g, ' ')
  .replace(/\bv?\d+\.\d+\.\d+[\w.-]*/g, ' ')
  .replace(/^#{1,6}\s.*$/gm, '').replace(/\d+(?:\.\d+)?\s*[節章]/g, ' ').replace(/(\d+)\s*分\s*(\d+)\s*秒/g, (m, a, b) => `${Number(a) * 60 + Number(b)}秒`);

/** 本文の数。同じ値の書き方の揺れ(空白、桁区切り)をそろえて返す: 値 → 出てくる行の先頭 */
export function figures(text) {
  const out = new Map();
  for (const line of clean(text).split('\n')) {
    const re = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)(?:\\s*[〜~–-]\\s*(\\d[\\d,]*(?:\\.\\d+)?))?\\s*(${UNIT})(?![A-Za-z])|(?<![\\d.])(\\d+\\.\\d+)(?![\\d.])`, 'g');
    for (const m of line.matchAll(re)) {
      const n = (x) => x.replace(/,/g, '');
      const key = m[4] ? m[4] : `${n(m[1])}${m[2] ? `〜${n(m[2])}` : ''}${m[3].replace('％', '%')}`;
      if (!out.has(key)) out.set(key, line.trim().slice(0, 80));
    }
  }
  return out;
}

const tables = (t) => (clean(t).match(/^\s*\|[\s:|-]+\|\s*$/gm) || []).length;
const codes = (t) => Math.floor((clean(t).match(/^\s*```/gm) || []).length / 2);

/** 失ったもの。ok は承知した値の集合 */
export function dropped(before, after, ok = new Set()) {
  const now = figures(after);
  const flat = clean(after).replace(/[\s,]/g, '');
  const values = [...figures(before)].filter(([k]) => !now.has(k) && !flat.includes(k) && !ok.has(k)).map(([value, line]) => ({ value, line }));
  return { values, tables: Math.max(0, tables(before) - tables(after)), codeBlocks: Math.max(0, codes(before) - codes(after)) };
}

export function readOk(text) {
  const ok = new Set();
  for (const l of String(text).split(/\r?\n/)) {
    const [v, why] = l.split('\t');
    if (v?.trim() && !v.startsWith('#') && (why || '').trim().length >= 5) ok.add(v.replace(/[\s,]/g, ''));
  }
  return ok;
}

function main(argv) {
  const a = [...argv];
  const take = (n) => { const i = a.indexOf(n); return i < 0 ? null : a.splice(i, 2)[1]; };
  const json = a.includes('--json'); if (json) a.splice(a.indexOf('--json'), 1);
  const okFile = take('--ok');
  const rev = take('--git');
  const [first, second] = a;
  const cur = rev ? first : second;
  if (!cur) { console.error('使い方: node list_dropped.mjs [--ok <承知.txt>] [--json] (<前.md> | --git <コミット>) <今.md>'); return 2; }
  const after = fs.readFileSync(cur, 'utf8');
  const before = rev ? execFileSync('git', ['show', `${rev}:./${path.basename(cur)}`], { cwd: path.dirname(path.resolve(cur)), encoding: 'utf8' }) : fs.readFileSync(first, 'utf8');
  const r = dropped(before, after, okFile ? readOk(fs.readFileSync(okFile, 'utf8')) : new Set());
  if (json) console.log(JSON.stringify(r, null, 2));
  else {
    for (const v of r.values) console.log(`  消えた数 ${v.value}\t| ${v.line}`);
    console.log(`dropped: 数 ${r.values.length}、表 ${r.tables}、コード ${r.codeBlocks}`);
  }
  return r.values.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
