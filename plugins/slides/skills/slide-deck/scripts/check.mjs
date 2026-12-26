// スライドの原稿を検査する(PowerPoint は要らない)。
//
//   node <scripts>/check.mjs [<題材>…] [--strict] [--report out.json] [--human]
//
//   SL1  作業環境のパス(ドライブ名やホームから始まる絶対パス)を書かない。原稿のソースと、スライドの文の両方を見る
//   SL2  表現の規則。複数称・組織称はエラー、煽りの語は警告(型は lint/policies/expressions.json。無ければ同梱の policies/expressions.json)
//   SL3  題の長さ(34 字まで)。リードの長さは警告
//   SL4  内容のスライドに根拠の行(refs)がある。1 項目が長すぎれば警告
//   SL5  発表者ノートがある。量が目安から外れていれば警告
//   SL6  色と書体。純白・純黒と斜体はエラー、ブランドのトークンに無い色は警告
//   SL7  メタ情報(meta.json)が原稿と一致する。status が draft のあいだは警告、ready 以降はエラー
//   SL8  丹(人が触る場所の色)を使った箇所の一覧を出す(検査ではなく、人が意味を確かめるための一覧)
//   SL9  最初が表紙、最後が最終ページ(著者の行)。draft のあいだは警告
//   SL10 pptxgenjs を直接呼ばない(lib のヘルパーを通らない文字には日本語の禁則の指定が付かない)
//   SL11 生成AIの利用の開示が表紙にある(文の型は lint/policies/disclosure.json の notice。無ければ同梱の policies/disclosure.json。draft のあいだは警告)
//   SL12 本文が参照だけのスライド(本文の文が「〜を参照」「詳しくは〜」で終わる。資料の中の案内「(Part 9)」は除く。面の文が根拠の行より短い)。警告
//   SL13 説明がノートにしか無いスライド(面の文が短く、ノートが長い。表だけを置いて「なぜ・だから何か」が面に無い)。警告
//   SL14 初出で定義していない記号・略号(G-3、SG-0、EV-0149、ADR、RACI など)。記号の系統ごとに、最初に出たスライドで警告
//   SL15 密度の上限(brand/08-slides.md 7 章。面の文字数、1 行の字数、並べる項目、注記、表)。draft のあいだは警告、ready 以降はエラー
//   SL16 型の偏り(同じ型の内容のスライドが 4 枚以上続く、1 つの型が 4 割を超える、図の無い枚が半分を超える。brand/08-slides.md 5.2)。警告
//   SL17 点検の記録(reviews/ledger.json)。読者役の点検と照合の指摘に、1 件ずつ採否があり、直し終えた版が今の原稿と同じ。draft のあいだは警告、ready 以降はエラー
//   SL12〜SL14 は「読者に伝わるか」の機械で見られる一部です(references/authoring.md)。残りは読者役の点検が見ます(references/review.md)
//
// 見た目(はみ出し・重なり)は機械では PowerPoint が要るので、qa.ps1 で検査します(references/layout-qa.md)。
// 内容が正本に支えられているかは、別の担当の照合で確かめます(references/factcheck.md)。

import fs from 'node:fs';
import path from 'node:path';
import { readJson, readPolicy, Report, parseArgs, finish, isMain, findLocalPaths } from './support.mjs';
import { ROOT, TOKENS_PATH, brandHexes, humanHexes, authorOf } from './lib.mjs';
import { helpIfAsked, assemble, findProblems, listParts, listTopics, slideText, OUT_DIR, SLIDES_DIR } from './deck.mjs';
import { computed, compareMeta, readMeta, metaPath } from './meta.mjs';
import { checkTopicLedger, ledgerPath } from './reviews.mjs';

const EXPRESSIONS = 'expressions.json';

/** Patterns from the shared expression policy: corporate pronouns (error) and hype (warning). */
export function expressionRules(policy = readPolicy(EXPRESSIONS)) {
  return {
    pronouns: (policy.corporate_pronouns?.patterns || []).map((p) => new RegExp(p)),
    hype: (policy.hype?.patterns || []).map((p) => ({ label: p.label, re: new RegExp(p.pattern) })),
  };
}

/**
 * SL2 on one text. Returns [{ severity, message }].
 * canonTerms (deck.json "canonTerms"): words of the source document quoted as they are. A hype pattern whose match lies
 * inside one of them is not a finding; it is counted in matched so that the output still says it was seen.
 */
export function checkExpressions(text, rules = expressionRules(), canonTerms = [], matched = []) {
  const out = [];
  const inCanon = (m) => canonTerms.find((t) => {
    for (let i = text.indexOf(t); i >= 0; i = text.indexOf(t, i + 1)) if (i <= m.index && m.index + m[0].length <= i + t.length) return true;
    return false;
  });
  for (const re of rules.pronouns) {
    const m = re.exec(text);
    if (m) out.push({ severity: 'error', message: `複数称・組織称「${m[0]}」があります。個人の発信なので「私」「著者」「本標準」「本書」にします` });
  }
  for (const { label, re } of rules.hype) {
    const m = re.exec(text);
    if (!m) continue;
    const term = inCanon(m);
    if (term) { matched.push(term); continue; }
    out.push({ severity: 'warning', message: `煽りの語(${label})「${m[0]}」があります。正本の語をそのまま引いているなら、deck.json の canonTerms に正本の語(「${m[0]}」を含む句)を足します。言い換えで強めたのなら直します` });
  }
  return out;
}

/** SL6 / SL8 / SL10 on the source of one Part file. Returns { items: [{ severity, code, line, message }], human: [{ line, text }] }. */
export function checkSource(text, { brand = brandHexes(), human = humanHexes() } = {}) {
  const items = [];
  const humanUses = [];
  const humanSet = new Set(human);
  text.replace(/\r\n/g, '\n').split('\n').forEach((line, i) => {
    const n = i + 1;
    const code = line.replace(/\/\/.*$/, ''); // comments may name colours and rules freely
    if (/\bitalic\s*:\s*true/.test(code)) items.push({ severity: 'error', code: 'SL6', line: n, message: '斜体(italic: true)は使いません。日本語の書体は斜体を持たず、合成の斜体は読みにくいためです。書名は『』、語は「」で示します' });
    for (const m of code.matchAll(/(['"`])#?([0-9a-fA-F]{6})\1/g)) {
      const hex = m[2].toUpperCase();
      if (hex === 'FFFFFF' || hex === '000000') items.push({ severity: 'error', code: 'SL6', line: n, message: `${hex === 'FFFFFF' ? '純白' : '純黒'}(${hex})は使いません。地は K.paper、文字は K.ink を使います` });
      else if (!brand.has(hex)) items.push({ severity: 'warning', code: 'SL6', line: n, message: `色 ${hex} はブランドのトークン(brand/dist/tokens.flat.json)にありません。L.K の色を使います` });
      if (humanSet.has(hex)) humanUses.push({ line: n, text: line.trim() });
    }
    if (/\b(?:K|HEX)\.human\w*|\b(?:C|HEX)\.accent2\b|kind:\s*['"]human\w*['"]|L\.note\(\s*\w+\s*,\s*['"](?:human|decide)['"]/.test(code)) {
      if (!humanUses.some((h) => h.line === n)) humanUses.push({ line: n, text: line.trim() });
    }
    if (/\.(addText|addTable|addChart|addNotes)\s*\(/.test(code)) items.push({ severity: 'warning', code: 'SL10', line: n, message: 'pptxgenjs を直接呼んでいます。L.T / L.table / L.bar などのヘルパーを使います(直接呼ぶと日本語の禁則の指定とブランドの色が付きません)。発表者ノートは L.content の notes に書きます' });
  });
  return { items, human: humanUses };
}

// ---- SL12〜SL14: 読者に伝わるか(機械で見られる部分だけ) ----

/** Thresholds. A topic may override any of them with deck.json "reader": { … }. */
export const READER_DEFAULTS = {
  faceMin: 60, // SL12: face text (lead, body, tables) shorter than this, and shorter than the evidence line, is "reference only"
  proseMin: 40, // SL13: sentences on the face (lead and body, tables excluded) shorter than this …
  notesExplain: 200, // … while the speaker notes are at least this long
  knownTerms: ['AI', 'API', 'PR', 'CI', 'CD', 'OSS', 'PDF', 'URL', 'ID', 'IT', 'QA', 'LLM', 'SNS', 'KPI', 'UI', 'UX', 'DB', 'OK', 'JSON', 'YAML', 'HTTP', 'HTTPS', 'SQL', 'OS', 'PC', 'ISO', 'IEC', 'JIS', 'CC', 'BY', 'NG', 'FAQ', 'Q', 'A', 'PoC', 'SaaS', 'GPU', 'CPU', 'PART', 'YYYY', 'MM', 'DD'],
};

const chars = (s) => [...String(s || '')].length;
const strip = (s) => String(s || '').replace(/\s+/g, '');

/** What the reader reads on the face of the slide, without the title and the evidence line. */
export function faceParts(rec) {
  const prose = [rec.lead, ...rec.texts.filter((t) => t.role === 'body').map((t) => t.text)].filter(Boolean);
  const cells = rec.tables.flat(2).filter(Boolean);
  return { prose, cells, refs: Object.values(rec.refs || {}).join(' ') };
}

// A sentence that sends the reader elsewhere instead of saying something.
// A pointer to another place in the same deck ("(Part 12)", "→ Part 3") is navigation, not a referral: it is not matched.
// A sentence that only sends the reader there still is ("詳しくは Part 3", "Part 3 で扱う").
const REFERRAL_END = /(?:参照(?:のこと|する|してください|します)?|詳しくは[^。]*|詳細は[^。]*|に譲る|に譲ります|を見る|を見てください|で扱う|で扱います)\s*[。．]?\s*$/;
const LABEL_MAX = 8; // short labels such as 「第 1 章」「Part 0」 are not sentences

/** SL12 on one slide record. Returns [{ severity, message }]. */
export function checkReferralOnly(rec, opt = READER_DEFAULTS) {
  if (rec.kind !== 'content') return [];
  const out = [];
  const { prose, cells, refs } = faceParts(rec);
  const sentences = prose.flatMap((p) => p.split(/\n+/)).map((s) => s.trim()).filter((s) => chars(strip(s)) > LABEL_MAX);
  const hit = sentences.find((s) => REFERRAL_END.test(s));
  if (hit) out.push({ severity: 'warning', message: `本文が参照で終わっています(「${hit.length > 40 ? `…${hit.slice(-40)}` : hit}」)。参照の先に書いてあることを、このスライドの主張として 1 文で書きます。参照は根拠の行に置きます` });
  const face = chars(strip(prose.join('') + cells.join('')));
  const ref = chars(strip(refs));
  if (face < (opt.faceMin ?? READER_DEFAULTS.faceMin) && ref > face) out.push({ severity: 'warning', message: `面の文が ${face} 字で、根拠の行(${ref} 字)より短い。参照だけのスライドになっていないか。主張・なぜ・だから何かを面に書きます` });
  return out;
}

/** SL13 on one slide record. */
export function checkNotesOnly(rec, opt = READER_DEFAULTS) {
  if (rec.kind !== 'content') return [];
  const { prose } = faceParts(rec);
  const p = chars(strip(prose.join('')));
  const n = chars(strip(rec.notes));
  if (p < (opt.proseMin ?? READER_DEFAULTS.proseMin) && n >= (opt.notesExplain ?? READER_DEFAULTS.notesExplain)) {
    return [{ severity: 'warning', message: `面の文(リードと本文、表を除く)が ${p} 字で、ノートが ${n} 字です。説明がノートにしか無いと、配布した資料だけを読む人には「なぜ・だから何か」が伝わりません。要点を 1〜2 文、面に書きます` }];
  }
  return [];
}

// ---- SL15 / SL16: 密度と型の偏り(brand/08-slides.md 5.2・7 章。値は brand/dist/tokens.flat.json の slide.density.*) ----

/** Density limits from the brand tokens; deck.json `density` overrides single values. */
export function densityLimits(over = {}) {
  const flat = readJson(TOKENS_PATH);
  const d = Object.fromEntries(Object.entries(flat).filter(([k]) => k.startsWith('slide.density.')).map(([k, v]) => [k.slice('slide.density.'.length), v]));
  return { ...d, ...over };
}

// A deck published before SL15 existed keeps its overruns as warnings: --density-legacy=<topic>[,<topic>] (checkTopic: densityLegacy).
const FIGURES = new Set(['flow', 'box', 'image', 'loop', 'bar', 'line', 'stat']);

/** The layout of a content slide as the set of helpers that built it (text boxes and arrows do not count). */
export function layoutSignature(rec) {
  const names = [...new Set((rec.built || []).map((b) => b.h).filter((h) => h !== 'T' && h !== 'arrow'))].sort();
  return names.length ? names.join('+') : 'text';
}

const HELPER_NAMES = { table: '表', note: '注記', card: 'カード', bullets: '箇条書き', flow: '流れ図', box: '図の箱', stat: '数', code: 'コード', T: '文字の箱', bar: 'グラフ', line: 'グラフ', loop: '図', image: '図' };

/** Where the characters on the face are: [{ name, count, chars }] largest first (tables and each helper the Part called). */
export function densityBreakdown(rec) {
  const by = new Map();
  const add = (name, chars, one = true) => {
    const e = by.get(name) || { name, count: 0, chars: 0 };
    e.chars += chars;
    if (one) e.count += 1;
    by.set(name, e);
  };
  rec.tables.forEach((t) => add('表', chars(strip(t.flat(2).filter(Boolean).join('')))));
  // Body text by the helper that drew it; the number of helpers comes from rec.built (one call may draw several boxes).
  for (const t of rec.texts.filter((x) => x.role === 'body' && x.h !== 'table')) add(t.h ? HELPER_NAMES[t.h] || t.h : '直接の文字', chars(strip(t.text)), false);
  for (const b of rec.built || []) if (b.h !== 'table' && by.has(HELPER_NAMES[b.h] || b.h)) by.get(HELPER_NAMES[b.h] || b.h).count += 1;
  return [...by.values()].filter((e) => e.chars > 0).sort((a, b) => b.chars - a.chars);
}

/** SL15 on one slide record: one finding that lists every limit the face exceeds, and where the characters are. */
export function checkDensity(rec, lim = densityLimits(), severity = 'warning') {
  if (rec.kind !== 'content') return [];
  const { cells } = faceParts(rec);
  const body = rec.texts.filter((t) => t.role === 'body').map((t) => t.text);
  const p = chars(strip(body.join('')));
  const total = p + chars(strip(cells.join('')));
  const built = rec.built || [];
  const over = [];
  let countsChars = false;
  if (total > lim.charsTotalMax) { over.push(`面の文字が ${total} 字(表を含めて ${lim.charsTotalMax} 字まで。${total - lim.charsTotalMax} 字多い)`); countsChars = true; }
  else if (p > lim.charsMax) { over.push(`表を除く文字が ${p} 字(${lim.charsMax} 字まで。${p - lim.charsMax} 字多い)`); countsChars = true; }
  const wide = built.map((b) => ({ ...b, per: b.w && b.size ? Math.floor((b.w * 72) / b.size) : 0 })).filter((b) => b.per > lim.lineCharsMax && b.chars > b.per).sort((x, y) => y.per - x.per)[0];
  if (wide) over.push(`1 行が約 ${wide.per} 字の${HELPER_NAMES[wide.h] || wide.h}がある(${lim.lineCharsMax} 字まで。2 段に組むか、図にします)`);
  const notes = built.filter((b) => b.h === 'note').length;
  if (notes > lim.notesMax) over.push(`注記が ${notes} つ(${lim.notesMax} つまで)`);
  const cards = built.filter((b) => b.h === 'card').length;
  const items = Math.max(cards, ...built.filter((b) => b.n).map((b) => b.n), 0);
  if (items > lim.itemsMax) over.push(`並べた項目が ${items} つ(${lim.itemsMax} つまで)`);
  for (const t of rec.tables) {
    const cols = Math.max(0, ...t.map((r) => r.length));
    if (t.length > lim.tableRowsMax || cols > lim.tableColsMax) over.push(`表が ${t.length} 行 × ${cols} 列(${lim.tableRowsMax} 行 × ${lim.tableColsMax} 列まで)`);
  }
  if (!over.length) return [];
  const parts = densityBreakdown(rec);
  const refs = chars(strip(Object.values(rec.refs || {}).join('')));
  const detail = countsChars && parts.length ? `。内訳: ${parts.map((e) => `${e.name}${e.count > 1 ? ` ${e.count} つ` : ''} ${e.chars} 字`).join('、')}${refs ? `(根拠の行 ${refs} 字と、題・リードは数えない)` : '(題・リードは数えない)'}` : '';
  return [{ severity, message: `密度の上限を超えています: ${over.join('、')}${detail}。文字を小さくして収めず、削る → 図にする → 分ける → 参照資料へ移す、の順に直します` }];
}

/**
 * deck.json "accept": [{ "rule": "SL16", "parts": ["p05"], "reason": "…" }]. Only the run of one layout (SL16) can be
 * accepted, by Part, with a reason. Returns { accept, problems }.
 */
export function readAccept(config) {
  const problems = [];
  const accept = [];
  for (const [i, a] of (Array.isArray(config.accept) ? config.accept : config.accept ? [config.accept] : []).entries()) {
    const where = `deck.json の accept の ${i + 1} 件目`;
    if (a?.rule !== 'SL16') { problems.push(`${where}: 承知できるのは SL16(同じ型が続く)だけです(rule: "SL16")`); continue; }
    if (!Array.isArray(a.parts) || !a.parts.length || a.parts.some((x) => typeof x !== 'string')) { problems.push(`${where}: parts に Part の名前(["p05"])を書きます`); continue; }
    if (typeof a.reason !== 'string' || [...a.reason.trim()].length < 10) { problems.push(`${where}: reason に、同じ型を続ける理由を 10 字以上で書きます`); continue; }
    accept.push({ rule: a.rule, parts: a.parts, reason: a.reason.trim() });
  }
  return { accept, problems };
}

/** SL16 over a whole deck: runs of one layout, the share of one layout, and the share of slides without a figure. accepted collects runs inside accepted Parts. */
export function checkLayoutVariety(slides, lim = densityLimits(), accept = [], accepted = []) {
  const out = [];
  const content = slides.filter((r) => r.kind === 'content');
  let run = [];
  const flush = () => {
    if (run.length > lim.sameLayoutRunMax) {
      const ok = accept.find((a) => run.every((r) => a.parts.includes(r.part)));
      const span = `S${run[0].n}〜S${run.at(-1).n}`;
      if (ok) accepted.push({ rule: 'SL16', rec: run[lim.sameLayoutRunMax], parts: [...new Set(run.map((r) => r.part))], span, count: run.length, layout: layoutSignature(run[0]), reason: ok.reason });
      else out.push({ severity: 'warning', rec: run[lim.sameLayoutRunMax], message: `同じ型(${layoutSignature(run[0])})の内容のスライドが ${run.length} 枚続いています(${span}。${lim.sameLayoutRunMax} 枚まで)。伝えることの種類(流れ・階層・層・部分と全体・比較・数・要旨)を枚ごとに決め、合う型を選びます。意図して続けるなら、deck.json の accept に Part と理由を書きます` });
    }
    run = [];
  };
  for (const rec of slides) {
    if (rec.kind !== 'content') { flush(); continue; }
    if (run.length && layoutSignature(run[0]) !== layoutSignature(rec)) flush();
    run.push(rec);
  }
  flush();
  if (content.length >= 10) {
    const count = new Map();
    for (const r of content) count.set(layoutSignature(r), (count.get(layoutSignature(r)) || 0) + 1);
    const [sig, n] = [...count].sort((x, y) => y[1] - x[1])[0];
    if (n / content.length > lim.sameLayoutShareMax) out.push({ severity: 'warning', rec: content[0], message: `内容のスライド ${content.length} 枚のうち ${n} 枚(${Math.round((n / content.length) * 100)}%)が同じ型(${sig})です(${Math.round(lim.sameLayoutShareMax * 100)}% まで)。全枚を縮小して並べて見ます(sheet.mjs)` });
    const noFigure = content.filter((r) => !(r.built || []).some((b) => FIGURES.has(b.h)) && !r.images).length;
    if (noFigure / content.length > 0.5) out.push({ severity: 'warning', rec: content[0], message: `内容のスライド ${content.length} 枚のうち ${noFigure} 枚に図・グラフ・数がありません(文と表とカードだけ)。関係・順序・構造を文で書いていないかを確かめます` });
  }
  return out;
}

// Symbols such as G-3, SG-0, SC-M, EV-0149, XYZ-0001, R1, E0, Sev1, and bare acronyms such as ADR, RACI.
const SYMBOL_RE = /(?<![A-Za-z0-9_.@/-])([A-Z][A-Za-z]{0,4})(?:-(\d{1,4}|[A-Z]{1,2})|(\d{1,2}))(?![A-Za-z0-9_])/g;
const ACRONYM_RE = /(?<![A-Za-z0-9_.@/-])([A-Z]{2,6})(?![A-Za-z0-9_-])/g;

/** Symbol families in a text: "G-" for G-3, "EV-" for EV-0149, "R" for R1, "ADR" for ADR. Returns [{ family, token, index }]. */
export function symbolsIn(text, known = READER_DEFAULTS.knownTerms) {
  const knownSet = new Set(known);
  const out = [];
  for (const m of String(text || '').matchAll(SYMBOL_RE)) {
    const family = m[2] !== undefined ? `${m[1]}-` : m[1];
    if (knownSet.has(m[1]) || knownSet.has(m[0])) continue;
    out.push({ family, token: m[0], index: m.index });
  }
  for (const m of String(text || '').matchAll(ACRONYM_RE)) {
    if (knownSet.has(m[1])) continue;
    out.push({ family: m[1], token: m[0], index: m.index });
  }
  return out;
}

// After the token: (…), ：, =, は, とは, って. Before the token: 「名前(」. A range G-1〜G-8 counts as the token.
const DEF_AFTER = /^(?:\s*[〜~～]\s*[A-Z][A-Za-z]{0,4}-?[0-9A-Z]{1,4})?\s*(?:[(（:：=＝]|とは|は|って|=)/;
const DEF_BEFORE = /[぀-ヿ㐀-鿿A-Za-z]\s*[(（]\s*$/;

/** Is the family explained on this slide? Text only; the reader cannot see the notes or follow the evidence line. */
export function definesSymbol(rec, family, known) {
  const { prose, cells } = faceParts(rec);
  const texts = [rec.title, ...prose, ...cells].filter(Boolean);
  for (const t of texts) {
    for (const s of symbolsIn(t, known).filter((x) => x.family === family)) {
      if (DEF_AFTER.test(t.slice(s.index + s.token.length))) return true;
      if (DEF_BEFORE.test(t.slice(0, s.index))) return true;
    }
  }
  // A glossary row: one cell holds the symbol (and little else), another cell in the row explains it.
  for (const table of rec.tables) {
    for (const row of table) {
      const i = row.findIndex((c) => symbolsIn(c, known).some((x) => x.family === family) && chars(strip(c)) <= 16);
      if (i >= 0 && row.some((c, j) => j !== i && chars(strip(c)) >= 3 && !/^[\d\s.,〜~-]+$/.test(c) && !symbolsIn(c, known).length)) return true;
    }
  }
  return false;
}

/** SL14 over a whole deck. Returns [{ severity, rec, family, message }], one per undefined family at its first slide. */
export function checkSymbols(slides, opt = READER_DEFAULTS) {
  const known = [...READER_DEFAULTS.knownTerms, ...(opt.knownTerms || [])];
  const seen = new Map(); // family -> { rec, defined, uses }
  for (const rec of slides) {
    if (rec.kind !== 'content' && rec.kind !== 'divider') continue;
    const { prose, cells } = faceParts(rec);
    const families = new Set(symbolsIn([rec.title, ...prose, ...cells].join('\n'), known).map((s) => s.family));
    for (const f of families) {
      const st = seen.get(f);
      if (st) { st.uses += 1; continue; }
      seen.set(f, { rec, defined: definesSymbol(rec, f, known), uses: 1, token: symbolsIn([rec.title, ...prose, ...cells].join('\n'), known).find((s) => s.family === f).token });
    }
  }
  const out = [];
  for (const [family, st] of seen) {
    if (st.defined) continue;
    out.push({ severity: 'warning', rec: st.rec, family, message: `直す場所: 広く知られた略語なら deck.json の reader.knownTerms、題材の語なら、このスライドの面(「${st.token}(意味)」の 1 行)か、先に置く用語の表。記号「${st.token}」(系統 ${family}、${st.uses} 枚で使用)を、初めて出るこのスライドで説明していません` });
  }
  return out;
}

const lineOfTitle = (src, title) => {
  if (!title) return null;
  const i = src.indexOf(title);
  return i < 0 ? null : src.slice(0, i).split('\n').length;
};

/** Where each rule comes from and where its value lives (references/rules.md has the same table). Appended to every message. */
export const RULE_SOURCES = {
  SL0: 'references/setup.md 3・4 節',
  SL1: 'references/authoring.md 1 節「言葉」。型は expressions.json の local_paths',
  SL2: 'kusaka-brand 02-typography.md 6 節・03-voice-and-tone.md 2.2。型は expressions.json、正本の語は deck.json の canonTerms',
  SL3: 'kusaka-brand 08-slides.md 5.4。値はトークン slide.density.titleChars・leadChars、deck.json の titleMax・leadMax',
  SL4: 'kusaka-brand 08-slides.md 6.6、references/authoring.md 3 節。値は deck.json の refMax',
  SL5: 'references/authoring.md 3 節。値は deck.json の notesMin・notesMax',
  SL6: 'kusaka-brand 02-typography.md 4 節・08-slides.md 4 節',
  SL7: 'references/setup.md 5 節',
  SL9: 'kusaka-brand 08-slides.md 5 節・06-identity.md。名乗りは deck.json の author',
  SL10: 'references/authoring.md 4 節',
  SL11: 'kusaka-brand 03-voice-and-tone.md 4 節。型は disclosure.json',
  SL12: 'references/authoring.md 1 節。値は deck.json の reader.faceMin',
  SL13: 'references/authoring.md 1 節。値は deck.json の reader.proseMin・notesExplain',
  SL14: 'references/authoring.md 1 節「言葉」、kusaka-brand 04-writing-mechanics.md 5 節',
  SL15: 'kusaka-brand 08-slides.md 7 節。値はトークン slide.density.*、deck.json の density',
  SL16: 'kusaka-brand 08-slides.md 5.1・5.2・8 節。値はトークン slide.density.sameLayout*、deck.json の density。承知は deck.json の accept',
  SL17: 'references/review.md 3 節「点検の記録」。記録は reviews.mjs が書く',
};

export async function checkTopic(topic, report = new Report('slides'), { rules = expressionRules(), densityLegacy = [], reviewLegacy = [] } = {}) {
  report.sources ??= RULE_SOURCES;
  let parts;
  try {
    parts = listParts(topic);
  } catch (e) {
    report.error(`${SLIDES_DIR}/${topic}/deck.json`, 'SL0', `Part の一覧を読めません: ${e.message}`);
    return { report, human: [] };
  }
  const draftMeta = (() => { const m = readMeta(topic); return !m || m.status === 'draft'; })();
  for (const p of parts.filter((x) => x.missing)) report.add(draftMeta ? 'warning' : 'error', `${SLIDES_DIR}/${topic}/deck.json`, 'SL0', `Part ${p.name} は未作成です(deck.json の parts にあり、${p.rel} が無い)。組み立てでは飛ばします。status が ready 以降はエラーです`);
  parts = parts.filter((x) => !x.missing);
  const sources = new Map();
  const humanList = [];
  for (const f of [`${SLIDES_DIR}/${topic}/deck.json`, ...parts.map((p) => p.rel)]) {
    report.file(f);
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
    sources.set(f, src);
    for (const h of findLocalPaths(src)) report.error(f, 'SL1', `作業環境のパス「${h.found}」があります。手元の絶対パスを書かず、リポジトリ内の相対パスか「正本の写し」のような言い方にします`, h.line);
    if (!f.endsWith('.mjs')) continue;
    const r = checkSource(src);
    for (const i of r.items) report.add(i.severity, f, i.code, i.message, i.line);
    for (const h of r.human) humanList.push(`${f}:${h.line}: ${h.text}`);
  }

  let built;
  try {
    built = await assemble(topic, { icons: false });
  } catch (e) {
    report.error(`${SLIDES_DIR}/${topic}/deck`, 'SL0', `原稿を組み立てられません: ${e.message}`);
    return { report, human: humanList };
  }
  const { L, config, map } = built;
  const reader = { ...READER_DEFAULTS, ...(config.reader || {}) };
  const canonTerms = Array.isArray(config.canonTerms) ? config.canonTerms.filter((t) => typeof t === 'string' && t) : [];
  const canonSeen = [];
  const { accept, problems: acceptProblems } = readAccept(config);
  for (const m of acceptProblems) report.error(`${SLIDES_DIR}/${topic}/deck.json`, 'SL16', m);
  const fileOf = (rec) => map.find((m) => m.part === rec.part)?.file || `${SLIDES_DIR}/${topic}/deck`;
  const where = (rec) => `S${rec.n}「${rec.title}」`;
  for (const p of findProblems(L.slides, config)) {
    const f = fileOf(p);
    report.add(p.severity, f, p.code, `${where(p)} ${p.message}`, lineOfTitle(sources.get(f) || '', p.title));
  }
  for (const rec of L.slides) {
    const f = fileOf(rec);
    const text = slideText(rec);
    const line = lineOfTitle(sources.get(f) || '', rec.title);
    for (const e of checkExpressions(text, rules, canonTerms, canonSeen)) report.add(e.severity, f, 'SL2', `${where(rec)} ${e.message}`, line);
    for (const e of checkReferralOnly(rec, reader)) report.add(e.severity, f, 'SL12', `${where(rec)} ${e.message}`, line);
    for (const e of checkNotesOnly(rec, reader)) report.add(e.severity, f, 'SL13', `${where(rec)} ${e.message}`, line);
  }
  const draftNow = (() => { const m = readMeta(topic); return !m || m.status === 'draft'; })();
  const limits = densityLimits(config.density || {});
  for (const rec of L.slides) {
    const f = fileOf(rec);
    for (const e of checkDensity(rec, limits, draftNow || densityLegacy.includes(topic) ? 'warning' : 'error')) report.add(e.severity, f, 'SL15', `${where(rec)} ${e.message}`, lineOfTitle(sources.get(f) || '', rec.title));
  }
  const accepted = [];
  for (const e of checkLayoutVariety(L.slides, limits, accept, accepted)) {
    const f = fileOf(e.rec);
    report.add(e.severity, f, 'SL16', `${where(e.rec)} ${e.message}`, lineOfTitle(sources.get(f) || '', e.rec.title));
  }
  // Accepted runs stay in the output (count, where, reason) so that a new run is not hidden behind them.
  for (const a of accepted) report.accept(fileOf(a.rec), 'SL16', `${a.parts.join(', ')} ${a.span}: 同じ型(${a.layout})が ${a.count} 枚続く。理由: ${a.reason}`);
  if (canonSeen.length) report.note(`SL2: 正本の語(deck.json の canonTerms)として照合した煽りの語 ${canonSeen.length} 件(${[...new Set(canonSeen)].join('、')})`);
  for (const e of checkSymbols(L.slides, reader)) {
    const f = fileOf(e.rec);
    report.add(e.severity, f, 'SL14', `${where(e.rec)} ${e.message}`, lineOfTitle(sources.get(f) || '', e.rec.title));
  }

  const meta = readMeta(topic);
  const draft = !meta || meta.status === 'draft';
  if (L.slides.length) {
    const first = L.slides[0];
    const last = L.slides.at(-1);
    if (first.kind !== 'cover') report.add(draft ? 'warning' : 'error', fileOf(first), 'SL9', '最初のスライドが表紙(L.cover)ではありません');
    const authorLine = authorOf(config).line;
    if (last.kind !== 'closing' || !last.texts.some((t) => t.text.includes(authorLine))) report.add(draft ? 'warning' : 'error', fileOf(last), 'SL9', `最後のスライドが最終ページ(L.closing。「${authorLine}」とリンク 3 つまで)ではありません`);
    const notice = new RegExp(readPolicy('disclosure.json').notice.pattern);
    if (!first.texts.some((t) => notice.test(t.text))) report.add(draft ? 'warning' : 'error', fileOf(first), 'SL11', '表紙に生成AIの利用の開示がありません。L.cover は既定で 1 文を置きます(disclosure: false で消していないかを確かめます)');
  } else {
    report.warn(`${SLIDES_DIR}/${topic}/deck`, 'SL9', 'Part ファイルがありません(deck/pNN.mjs)');
  }

  report.file(metaPath(topic));
  for (const p of compareMeta(meta, await computed(topic))) report.add(p.severity, metaPath(topic), 'SL7', p.message);
  // SL17: what the reviewers found, what was decided for each finding, and which version the decisions ended in.
  for (const p of checkTopicLedger(topic, meta, { legacy: reviewLegacy.includes(topic) })) report.add(p.severity, ledgerPath(topic), 'SL17', p.message);

  const dir = path.join(ROOT, OUT_DIR, topic);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'human-usage.txt'), humanList.length ? `${humanList.join('\n')}\n` : '', 'utf8');
  return { report, human: humanList, slides: L.slides.length };
}

if (isMain(import.meta.url)) {
  helpIfAsked('使い方: node check.mjs [<題材>…] [--strict] [--report out.json] [--human] [--quiet] [--density-legacy=<題材>[,<題材>]] [--review-legacy=<題材>[,<題材>]]\n原稿を検査します(SL1〜SL17。中身は references/checks.md)。題材を省くと slides/ の全ての題材を見ます。エラーがあれば非 0、--strict は警告でも非 0 で終わります。--human は、人が触る場所の色を使った行を表示します。--density-legacy は、密度の検査(SL15)ができる前に公開した題材の超過を、警告にとどめます。--review-legacy は、点検の記録(SL17)ができる前に公開した題材の欠けを、警告にとどめます。');
  const args = parseArgs();
  const report = new Report('slides');
  const topics = args.positional.length ? args.positional : listTopics();
  // Run from the wrong place, the tools see no topic at all; that must fail, not pass with nothing checked.
  if (!topics.length) report.error(SLIDES_DIR, 'SL0', `題材が 1 つもありません(${path.join(ROOT, SLIDES_DIR)})。スライドを置くリポジトリのルートで実行するか、--root=<dir> を渡します`);
  const densityLegacy = (args.values.get('density-legacy') || '').split(',').filter(Boolean);
  const reviewLegacy = (args.values.get('review-legacy') || '').split(',').filter(Boolean);
  for (const topic of topics) {
    if (!listTopics().includes(topic)) {
      report.error(`${SLIDES_DIR}/${topic}`, 'SL0', `題材 ${topic} がありません(${SLIDES_DIR}/${topic}/deck.json)`);
      continue;
    }
    const r = await checkTopic(topic, report, { densityLegacy, reviewLegacy });
    // SL8 is a list for a person to read, not a finding: 丹 must mean "a person judges or touches this".
    console.log(`  ${topic}: スライド ${r.slides ?? 0} 枚、丹(人が触る場所の色)の使用 ${r.human.length} 箇所 → ${OUT_DIR}/${topic}/human-usage.txt`);
    if (args.flags.has('human')) for (const h of r.human) console.log(`    丹 ${h}`);
  }
  // Where each rule comes from and where to change its value: one index (references/rules.md).
  if (report.items.length) report.note('規則ごとの正本の節と、値を変える場所は、slide-deck の references/rules.md の表にあります');
  finish(report, args);
}
