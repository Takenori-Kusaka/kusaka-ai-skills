// 点検の記録 slides/<題材>/reviews/ledger.json を作る・確かめる(SL17)。
//
//   node <scripts>/reviews.mjs <題材>                              記録と原稿の食い違いを出す(エラーがあれば非 0 で終わる)
//   node <scripts>/reviews.mjs <題材> --add reader=reviews/<file>   点検の出力を 1 回分として足す(読んだ版は、今の原稿のハッシュ)
//   node <scripts>/reviews.mjs <題材> --add factcheck=reviews/fc/<file>
//   node <scripts>/reviews.mjs <題材> --fixed                       採否を全部書き、直し終えた版(今の原稿のハッシュ)を記録する
//
// 点検の出力(読者役・照合)は、文書である。読んだだけでは、どの指摘を直し、どれを直さなかったかが残らない。
// この記録は、指摘を 1 件ずつ並べ、採否と理由を書かせる。直した後の原稿のハッシュを控え、今の原稿と違えば止める。
// 「指摘はあったが、採否で落として記録が無い」「直した後の版を誰も読んでいない」を、公開の前に止めるためである。
//
//   kind: reader(読者役) / factcheck(元の文書との照合) / design(意匠の読み手。指摘は手で足す)
//   decision: fix(直した) / keep(直さない。理由が要る)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from './lib.mjs';
import { cli, helpIfAsked, assertTopic, sourceHash, SLIDES_DIR } from './deck.mjs';

const abs = (p) => (path.isAbsolute(p) ? p : path.join(ROOT, p));
export const ledgerPath = (topic) => `${SLIDES_DIR}/${topic}/reviews/ledger.json`;
export const KINDS = ['reader', 'factcheck', 'design'];
export const REQUIRED_KINDS = ['reader', 'factcheck'];
export const DECISIONS = ['fix', 'keep'];
const REASON_MIN = 10;
const SHA = /^[0-9a-f]{64}$/;

/** The cells of one Markdown table row, or null when the line is not a row. */
function cells(line) {
  const t = line.trim();
  if (!t.startsWith('|') || !t.endsWith('|') || t.length < 2) return null;
  return t.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim());
}

// "題 4", "題４" and "**題4**" are the same number as "題4"
const plainNo = (x) => x.normalize('NFKC').replace(/[\s*_`]/g, '');
const NO_WORDS = /^(特に)?(なし|無し|無い)(?=$|[\s。、.,(（])|^[-—―ー]*$/;

/** Whether a reader's output holds the table of titles read before the pictures (rows 題1, 題2 …). */
export const hasTitleTable = (markdown) => String(markdown || '').split(/\r?\n/).some((l) => /^題\d+$/.test(plainNo(cells(l)?.[0] || '')));

/**
 * The findings a reviewer wrote, read from the tables of the output.
 *   reader:    a row whose first cell is a slide number, when the row says 言えない or its verdict cell holds △ or × → id "S<number>"
 *              a row 題<number> (the titles read before the pictures) with △, × or 言えない → id "題<number>". An output that has
 *              such rows also gives the unclear words of the first six slides, whatever their verdict → id "S<number>"
 *              every row 全<number> (a finding about the whole deck) → id "全<number>"
 *   factcheck: every row whose first cell is an item number ("3", "A3") → id as written
 * Returns { ids: [{ id, summary }], problems: [..] }. A repeated id is a problem: the record could not tell the two apart.
 */
export function parseFindings(markdown, kind) {
  const ids = [];
  const problems = [];
  if (kind === 'design') return { ids, problems };
  const seen = new Set();
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const titles = kind === 'reader' && hasTitleTable(markdown); // an output in the older form is read as before
  for (const line of lines) {
    const c = cells(line);
    if (!c || c.length < 2 || c.every((x) => /^:?-+:?$/.test(x))) continue;
    let id = null;
    if (kind === 'reader') {
      const whole = /^全\d+$/.test(plainNo(c[0]));
      const no = titles || whole ? plainNo(c[0]) : c[0];
      if (!whole && !/^題?\d+$/.test(no)) continue;
      const verdict = c.at(-1);
      const words = titles && /^[1-6]$/.test(no) && c.length > 3 && !NO_WORDS.test(c[2]);
      if (!(whole || /[△×✕]/.test(verdict) || words || c.slice(1).some((x) => /^「?言えない」?/.test(x)))) continue;
      id = /^\d/.test(no) ? `S${no}` : no;
    } else {
      if (!/^[A-Za-z]{0,3}\d+$/.test(c[0])) continue;
      id = c[0];
    }
    if (seen.has(id)) { problems.push(`指摘の番号「${id}」が 2 回あります。表ごとに違う番号(記事への指摘は A1、A2 …)を振ります`); continue; }
    seen.add(id);
    ids.push({ id, summary: [...c.slice(1).filter(Boolean).join(' / ')].slice(0, 80).join('') });
  }
  return { ids, problems };
}

/**
 * Check a ledger against the manuscript. Pure: readFile(relative path) returns the text of a review output, or null.
 * Returns [{ severity, message }]. While status is "draft" nothing is an error; from "ready" on, a missing or stale record stops.
 */
export function checkLedger(ledger, { status = 'draft', sha, readFile = () => null, legacy = false } = {}) {
  const hard = status === 'draft' || legacy ? 'warning' : 'error';
  const out = [];
  const add = (message, severity = hard) => out.push({ severity, message });
  if (!ledger) {
    if (status !== 'draft') add('点検の記録(reviews/ledger.json)がありません。読者役の点検と、元の文書との照合を、書き手と別の担当が行い、reviews.mjs <題材> --add で記録します。点検していない資料は、ready にしません');
    return out;
  }
  const rounds = Array.isArray(ledger.rounds) ? ledger.rounds : [];
  for (const kind of REQUIRED_KINDS) {
    if (!rounds.some((r) => r?.kind === kind)) add(`${kind === 'reader' ? '読者役の点検' : '元の文書との照合'}(kind: "${kind}")の記録がありません`);
  }
  const open = [];
  rounds.forEach((r, i) => {
    const where = `${i + 1} 回目の記録(${r?.kind || '種類なし'}、${r?.file || 'ファイルなし'})`;
    if (!KINDS.includes(r?.kind)) { add(`${where}: kind は ${KINDS.join(' / ')} のどれかにします`, 'error'); return; }
    if (!SHA.test(r.reviewedSha256 || '')) add(`${where}: reviewedSha256(担当が読んだ版の原稿のハッシュ)がありません`);
    const findings = Array.isArray(r.findings) ? r.findings : [];
    const text = r.file ? readFile(r.file) : null;
    if (r.kind !== 'design') {
      if (text === null) { add(`${where}: 点検の出力のファイルがありません`); return; }
      const parsed = parseFindings(text, r.kind);
      for (const p of parsed.problems) add(`${where}: ${p}`);
      const have = new Set(findings.map((f) => f?.id));
      const missing = parsed.ids.filter((x) => !have.has(x.id)).map((x) => x.id);
      if (missing.length) add(`${where}: 採否を書いていない指摘が ${missing.length} 件あります(${missing.slice(0, 12).join('、')}${missing.length > 12 ? ' …' : ''})。重さにかかわらず、1 件ずつ採否を書きます`);
    }
    for (const f of findings) {
      const at = `${where} の指摘 ${f?.id ?? '(番号なし)'}`;
      if (!DECISIONS.includes(f?.decision)) { open.push(f?.id); add(`${at}: decision が未記入です(fix: 直した / keep: 直さない)`); continue; }
      if (f.decision === 'keep' && [...String(f.reason || '').trim()].length < REASON_MIN) add(`${at}: 直さない理由(reason)を ${REASON_MIN} 字以上で書きます。理由を書けない指摘は、直します`);
      if (f.decision === 'fix' && /^全/.test(f.id || '') && [...String(f.reason || '').trim()].length < REASON_MIN) add(`${at}: 全体の指摘は、直した枚の番号と、直した後の文(reason)を ${REASON_MIN} 字以上で書きます`);
    }
  });
  // A round that led to fixes changed the deck: someone other than the writer has to read the changed version.
  for (const kind of REQUIRED_KINDS) {
    const of = rounds.filter((r) => r?.kind === kind);
    if (!of.length) continue;
    const fixed = of.findIndex((r) => (r.findings || []).some((f) => f?.decision === 'fix'));
    if (fixed >= 0 && !of.slice(fixed + 1).some((r) => r.reviewedSha256 && r.reviewedSha256 !== of[fixed].reviewedSha256)) {
      add(`${kind === 'reader' ? '読者役の点検' : '元の文書との照合'}で直した後の版を、別の担当が読んだ記録がありません。直した版で 2 回目を行い、記録します`);
    }
  }
  if (!SHA.test(ledger.fixedInSha256 || '')) add('fixedInSha256(採否を書き、直し終えた版の原稿のハッシュ)がありません。直し終えたら reviews.mjs <題材> --fixed で記録します');
  else if (sha && ledger.fixedInSha256 !== sha) add('点検の記録は、今の原稿より前の版のものです。記録の後に原稿を変えたら、変えた所を点検し直し、reviews.mjs <題材> --fixed で記録し直します');
  return out;
}

export function readLedger(topic) {
  const p = abs(ledgerPath(topic));
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}

export function writeLedger(topic, ledger) {
  const p = abs(ledgerPath(topic));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8');
}

/** Read a review output named in the ledger: a path relative to slides/<topic>/ that stays inside it. */
export function reviewReader(topic) {
  const base = abs(`${SLIDES_DIR}/${topic}`);
  return (rel) => {
    const p = path.resolve(base, rel);
    if (path.relative(base, p).startsWith('..') || !fs.existsSync(p)) return null;
    return fs.readFileSync(p, 'utf8');
  };
}

/** The findings of the ledger checked against the manuscript on disk. meta: the topic's meta.json (for status). */
export function checkTopicLedger(topic, meta, { legacy = false } = {}) {
  return checkLedger(readLedger(topic), { status: meta?.status || 'draft', sha: sourceHash(topic).sha256, readFile: reviewReader(topic), legacy });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  helpIfAsked('使い方: node reviews.mjs <題材>                              点検の記録と原稿の食い違いを出す\n        node reviews.mjs <題材> --add <kind>=<reviews/…>      点検の出力を 1 回分として足す(kind: reader / factcheck / design)\n        node reviews.mjs <題材> --fixed                      採否を書き、直し終えた版を記録する\n点検の記録(slides/<題材>/reviews/ledger.json)は、指摘を 1 件ずつ並べ、採否と理由を残します。中身は references/review.md 3 節。');
  const args = cli(process.argv.slice(2), ['add']);
  try {
    const topic = assertTopic(args.positional[0]);
    const sha = sourceHash(topic).sha256;
    const ledger = readLedger(topic) || { '//': '点検の記録。reviews.mjs が書く。手で書くのは findings の decision(fix / keep)・reason・note だけ(references/review.md 3 節)', rounds: [], fixedInSha256: null };
    if (args.values.has('add')) {
      const kv = args.values.get('add');
      const eq = kv.indexOf('=');
      const kind = eq < 0 ? '' : kv.slice(0, eq);
      const file = eq < 0 ? '' : kv.slice(eq + 1).replace(/\\/g, '/');
      if (!KINDS.includes(kind) || !file) throw new Error(`--add は <kind>=<ファイル> の形で書きます(kind: ${KINDS.join(' / ')})`);
      const text = reviewReader(topic)(file);
      if (text === null) throw new Error(`${SLIDES_DIR}/${topic}/${file} がありません(題材のフォルダからの相対パスで書きます)`);
      if (ledger.rounds.some((r) => r.file === file)) throw new Error(`${file} は、もう記録にあります。同じ出力を 2 回足しません`);
      const parsed = parseFindings(text, kind);
      for (const p of parsed.problems) console.error(`  ⚠ ${p}`);
      if (kind === 'reader' && !hasTitleTable(text)) console.error('  ⚠ 題だけの表(番号は 題1、題2 …)が見つかりません。冒頭の題と、○ の枚の分からない語は、記録に入りません(references/review.md 1 節)');
      if (kind === 'reader' && !parsed.ids.some((x) => x.id.startsWith('全'))) console.error('  ⚠ 全体の指摘の行(番号は 全1、全2 …)が見つかりません。繰り返す型と足りない問いを、ほかの形で書いていないかを見ます(無ければ、このままでよい。references/review.md 1 節)');
      ledger.rounds.push({ kind, file, reviewedSha256: sha, findings: parsed.ids.map((x) => ({ id: x.id, summary: x.summary, decision: null, reason: '' })) });
      ledger.fixedInSha256 = null;
      writeLedger(topic, ledger);
      console.log(`wrote ${ledgerPath(topic)}(${kind}、指摘 ${parsed.ids.length} 件。decision と reason を書きます)`);
    } else if (args.flags.has('fixed')) {
      const before = checkLedger({ ...ledger, fixedInSha256: sha }, { status: 'ready', sha, readFile: reviewReader(topic) });
      if (before.length) {
        for (const p of before) console.error(`  ✖ ${p.message}`);
        throw new Error('採否の記録がそろっていないので、直し終えた版として記録しません');
      }
      ledger.fixedInSha256 = sha;
      writeLedger(topic, ledger);
      console.log(`wrote ${ledgerPath(topic)}(直し終えた版 ${sha.slice(0, 12)})`);
    } else {
      const problems = checkLedger(readLedger(topic), { status: 'ready', sha, readFile: reviewReader(topic) });
      for (const p of problems) console.error(`  ${p.severity === 'error' ? '✖' : '⚠'} ${p.message}`);
      console.log(`reviews: ${topic}, problems ${problems.length}`);
      if (problems.some((p) => p.severity === 'error')) process.exitCode = 1;
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
