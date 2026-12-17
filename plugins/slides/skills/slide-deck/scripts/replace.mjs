// 原稿(Part のコード、deck.json、題材の .md)の文を、安全に置き換える。Node の標準の機能だけで動く。
//
//   node <scripts>/replace.mjs <file> --edits <edits.json> [--dry-run]
//
// edits.json は UTF-8 の JSON で、[{ "old": "置き換える前の文", "new": "置き換えた後の文" }, …]。
// old と new は、ファイルに書いてあるとおりの文字列(ソースの文字そのもの)である。JSON の "\n" は本物の改行になる。
// JS の文字列の中に、エスケープの \n を書きたいときは、JSON では "\\n" と書く。
//
// 守ること:
//   - 読み書きは UTF-8 に固定する(端末の文字コードに依らない)。UTF-8 として読めないファイルは止まる
//   - 各 old は、置き換える前のファイルの中に、ちょうど 1 回だけ出なければならない。0 回・2 回以上なら、何も書かない
//   - old どうしの範囲が重なれば、何も書かない
//   - ファイルの改行(CRLF / LF)と、先頭の BOM を保つ。old と new の改行は、ファイルの改行に合わせる
//   - 置き換えた後、.mjs / .js は node --check、.json は JSON.parse に通す。通らなければ、何も書かない

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HELP = `使い方: node replace.mjs <file> --edits <edits.json> [--dry-run]

原稿の文を置き換える。edits.json は [{ "old": "前の文", "new": "後の文" }, …](UTF-8 の JSON)。
各 old が、ファイルの中にちょうど 1 回出ること、置き換えた後に .mjs / .js が node --check を、.json が JSON.parse を通ることを
確かめてから書く。1 つでも満たさなければ、何も書かずに非 0 で終わる。読み書きは UTF-8 に固定し、改行(CRLF / LF)と BOM を保つ。
--dry-run は、確かめるだけで書かない。

JSON の "\\n" は本物の改行になる。JS の文字列の中のエスケープ \\n を書くときは "\\\\n" と書く。
置き換えは、文の単位(句点まで)で書く。短い語だけを old にすると、ほかの枚の同じ語に当たり、1 回でなくなる。`;

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Count non-overlapping occurrences and return their start indexes. */
export function occurrences(text, needle) {
  const at = [];
  if (!needle) return at;
  for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) at.push(i);
  return at;
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/**
 * Apply edits to a text. Every old must occur exactly once; ranges must not overlap.
 * @param {string} text the file content without BOM
 * @param {{old: string, new: string}[]} edits
 * @returns {{ text: string, problems: string[], applied: { line: number, old: string, new: string }[] }}
 */
export function applyEdits(text, edits) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const toEol = (s) => String(s).replace(/\r\n/g, '\n').replace(/\n/g, eol);
  const problems = [];
  const spans = [];
  edits.forEach((e, i) => {
    if (typeof e?.old !== 'string' || typeof e?.new !== 'string') { problems.push(`${i + 1} 件目: old と new は文字列にします`); return; }
    if (!e.old) { problems.push(`${i + 1} 件目: old が空です`); return; }
    const oldText = toEol(e.old);
    const at = occurrences(text, oldText);
    const head = e.old.length > 30 ? `${e.old.slice(0, 30)}…` : e.old;
    if (at.length !== 1) {
      problems.push(`${i + 1} 件目「${head}」が ${at.length} 回出ます(ちょうど 1 回にします。${at.length ? `行 ${at.map((a) => lineOf(text, a)).join(', ')}。前後の文まで含めて一意にします` : '空白・改行・引用符・全角と半角の違いを確かめます'})`);
      return;
    }
    spans.push({ i, from: at[0], to: at[0] + oldText.length, old: oldText, new: toEol(e.new) });
  });
  spans.sort((a, b) => a.from - b.from);
  for (let k = 1; k < spans.length; k++) {
    if (spans[k].from < spans[k - 1].to) problems.push(`${spans[k - 1].i + 1} 件目と ${spans[k].i + 1} 件目の範囲が重なっています(1 件にまとめます)`);
  }
  if (problems.length) return { text, problems, applied: [] };
  let out = text;
  for (const s of [...spans].reverse()) out = out.slice(0, s.from) + s.new + out.slice(s.to);
  return { text: out, problems, applied: spans.map((s) => ({ line: lineOf(text, s.from), old: s.old, new: s.new })) };
}

/** Syntax check of the result by file type. Returns an error message or null. */
export function syntaxError(file, text) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.json') {
    try { JSON.parse(text); return null; } catch (e) { return `JSON として読めません: ${e.message}`; }
  }
  if (ext === '.mjs' || ext === '.js') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slide-replace-'));
    const tmp = path.join(dir, `check${ext}`);
    try {
      fs.writeFileSync(tmp, text, 'utf8');
      const r = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
      if (r.status === 0) return null;
      const err = String(r.stderr || '');
      const line = (err.match(/:(\d+)\r?\n/) || [])[1];
      const what = (err.match(/^\w*Error: .*$/m) || [err.trim()])[0];
      return `置き換えた後の ${path.basename(file)}${line ? ` の行 ${line}` : ''} が構文の誤りになります(${what})。文字列の中の改行は \\n、引用符は \\' か別の引用符で書きます`;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  return null;
}

/** Read, edit, check and (unless dryRun) write one file. Returns { ok, problems, applied }. */
export function replaceInFile(file, edits, { dryRun = false } = {}) {
  let raw;
  try { raw = decoder.decode(fs.readFileSync(file)); } catch (e) { return { ok: false, problems: [`UTF-8 として読めません(${e.message})。UTF-8 で保存し直してから使います`], applied: [] }; }
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '';
  const r = applyEdits(bom ? raw.slice(1) : raw, edits);
  if (r.problems.length) return { ok: false, problems: r.problems, applied: [] };
  const err = syntaxError(file, r.text);
  if (err) return { ok: false, problems: [err], applied: r.applied };
  if (!dryRun) fs.writeFileSync(file, bom + r.text, 'utf8');
  return { ok: true, problems: [], applied: r.applied };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) { console.log(HELP); process.exit(0); }
  const file = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--edits');
  const ei = argv.indexOf('--edits');
  const editsFile = ei >= 0 ? argv[ei + 1] : (argv.find((a) => a.startsWith('--edits=')) || '').slice('--edits='.length);
  if (!file || !editsFile) { console.error(`✖ ファイルと --edits <edits.json> を渡します\n\n${HELP}`); process.exit(2); }
  let edits;
  try {
    edits = JSON.parse(decoder.decode(fs.readFileSync(editsFile)).replace(/^\uFEFF/, ''));
    if (!Array.isArray(edits)) throw new Error('配列にします');
  } catch (e) {
    console.error(`✖ ${editsFile} を読めません: ${e.message}`);
    process.exit(2);
  }
  if (!fs.existsSync(file)) { console.error(`✖ ${file} がありません`); process.exit(2); }
  const dryRun = argv.includes('--dry-run');
  const r = replaceInFile(file, edits, { dryRun });
  for (const p of r.problems) console.error(`  ✖ ${p}`);
  if (!r.ok) { console.error(`✖ ${file} は書いていません`); process.exit(1); }
  for (const a of r.applied) console.log(`  行 ${a.line}: 置き換えた(${[...a.old].length} 字 → ${[...a.new].length} 字)`);
  console.log(`${dryRun ? 'dry-run: 書いていません' : 'wrote'} ${file} (${r.applied.length} 件)`);
}
