// 題材(slides/<題材>/)の読み込みと組み立て。build / text / check / meta が共有する。
//
//   slides/<題材>/deck.json        題・フッター・根拠の行のラベル・パンくず(題材ごとの設定)
//   slides/<題材>/deck/pNN.mjs     Part ファイル。export default (L) => { … }
//   slides/<題材>/meta.json        メタ情報(枚数、原稿のハッシュ、正本の版、Docswell の URL)。meta.mjs が書く
//
// 出力物(pptx・PDF・PNG)は .tmp/slides/<題材>/ に書き、コミットしません(references/setup.md)。

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { ROOT, layoutFrom, makeLib, prepIcons, iconNames, fillCanon } from './lib.mjs';

export { fillCanon };

export const SLIDES_DIR = 'slides';
export const OUT_DIR = '.tmp/slides';

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const lf = (s) => s.replace(/\r\n/g, '\n');
const abs = (p) => (path.isAbsolute(p) ? p : path.join(ROOT, p));
const posix = (p) => p.split(path.sep).join('/');

/** Small CLI parser: --flag, --key value, --key=value. keys lists the options that take a value. */
export function cli(argv = process.argv.slice(2), keys = []) {
  const flags = new Set();
  const values = new Map();
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { positional.push(a); continue; }
    const key = a.slice(2);
    const eq = key.indexOf('=');
    if (eq >= 0) values.set(key.slice(0, eq), key.slice(eq + 1));
    else if (keys.includes(key) && i + 1 < argv.length && !argv[i + 1].startsWith('--')) values.set(key, argv[++i]);
    else flags.add(key);
  }
  return { flags, values, positional };
}

/** --help / -h: print the usage text and exit 0. */
export function helpIfAsked(usage, argv = process.argv.slice(2)) {
  if (!argv.includes('--help') && !argv.includes('-h')) return;
  console.log(`${usage}\n\n共通: --root=<dir>(slides/ と brand/ を持つリポジトリ。既定は環境変数 SLIDES_ROOT、無ければ実行した場所)。SLIDES_TOKENS でブランドのトークンの写しの場所を変えられます(既定 brand/dist/tokens.flat.json)。`);
  process.exit(0);
}

export function assertTopic(topic) {
  if (!topic || !/^[a-z0-9][a-z0-9-]*$/.test(topic)) throw new Error(`題材の名前は英小文字・数字・ハイフンにします(受け取った値: ${topic ?? '(なし)'})。PowerPoint の COM に渡すファイル名になるためです`);
  if (!fs.existsSync(abs(`${SLIDES_DIR}/${topic}/deck.json`))) throw new Error(`${SLIDES_DIR}/${topic}/deck.json がありません。題材の枠は references/setup.md の手順で作ります`);
  return topic;
}

/** Topics that have a deck.json, sorted. */
export function listTopics() {
  const dir = abs(SLIDES_DIR);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'deck.json'))).map((e) => e.name).sort();
}

export function loadConfig(topic) {
  return JSON.parse(fs.readFileSync(abs(`${SLIDES_DIR}/${topic}/deck.json`), 'utf8'));
}

/**
 * Part files in build order: deck.json "parts" if given, otherwise deck/p*.mjs sorted by name.
 * An entry of "parts" is a file name ("p03") or { "file": "p03", "part": "plan" }. Entries with "part" are numbered
 * Parts: they get the numbers partStart, partStart+1, … in this order (deck.json "partStart", default 1), and a Part
 * file reads them with L.no() / L.no('plan'), so inserting a Part renumbers the labels and the cross-references.
 * A listed file that does not exist yet is returned with missing: true (the build skips it and warns).
 */
export function listParts(topic, config = loadConfig(topic)) {
  const dir = abs(`${SLIDES_DIR}/${topic}/deck`);
  const found = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^p\d+[a-z]?\.mjs$/.test(f)).sort() : [];
  const listed = Array.isArray(config.parts) && config.parts.length;
  const entries = listed ? config.parts.map((p) => (typeof p === 'string' ? { file: p } : p)) : found.map((f) => ({ file: f }));
  const start = Number.isInteger(config.partStart) ? config.partStart : 1;
  const ids = new Set();
  let next = start;
  return entries.map((e) => {
    if (!e || typeof e.file !== 'string' || !/^[a-z0-9][a-z0-9-]*(\.mjs)?$/.test(e.file)) throw new Error(`deck.json の parts の項目 ${JSON.stringify(e)} は "pNN" か { "file": "pNN", "part": "<id>" } にします(英小文字・数字・ハイフン)`);
    const f = e.file.endsWith('.mjs') ? e.file : `${e.file}.mjs`;
    let no = null;
    if (e.part !== undefined) {
      if (typeof e.part !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(e.part)) throw new Error(`deck.json の parts の part「${e.part}」は英小文字・数字・ハイフンにします`);
      if (ids.has(e.part)) throw new Error(`deck.json の parts に part「${e.part}」が 2 つあります`);
      ids.add(e.part);
      no = next++;
    }
    const rel = `${SLIDES_DIR}/${topic}/deck/${f}`;
    return { name: f.replace(/\.mjs$/, ''), rel, file: abs(rel), id: e.part ?? null, no, missing: !fs.existsSync(abs(rel)) };
  });
}

/** The canon (source document) fields of meta.json: name, version, commit, confirmedAt … ({} when there is no meta.json). */
export function readCanon(topic) {
  const p = abs(`${SLIDES_DIR}/${topic}/meta.json`);
  if (!fs.existsSync(p)) return {};
  const c = JSON.parse(fs.readFileSync(p, 'utf8')).canon;
  return c && typeof c === 'object' ? c : {};
}

/**
 * Hash of the manuscript: deck.json, every Part file (line endings normalised) and meta.json "canon",
 * because the canon fields are printed on the slides ({canon.<key>} in deck.json, L.canon in a Part).
 */
export function sourceHash(topic, canon = readCanon(topic)) {
  const files = [`${SLIDES_DIR}/${topic}/deck.json`, ...listParts(topic).filter((p) => !p.missing).map((p) => p.rel)];
  const h = crypto.createHash('sha256');
  for (const f of files) h.update(`${posix(f)}\0${lf(fs.readFileSync(abs(f), 'utf8'))}\0`);
  h.update(`meta.json#canon\0${JSON.stringify(Object.keys(canon).sort().map((k) => [k, canon[k]]))}\0`);
  return { sha256: h.digest('hex'), files: files.map(posix) };
}

/**
 * Run the Part files against a fresh library.
 * @param {string} topic
 * @param {{ only?: string[]|null, icons?: boolean, canon?: object }} [opt] icons:false builds the structure only (no react / sharp).
 *   canon: the meta.json "canon" to print (default: read meta.json); meta.mjs passes the value it is about to write
 */
export async function assemble(topic, { only = null, icons = true, canon = readCanon(topic) } = {}) {
  const canonMissing = new Set();
  const config = fillCanon(loadConfig(topic), canon, canonMissing);
  const all = listParts(topic, config);
  let parts = all;
  if (only) {
    const missing = only.filter((n) => !parts.some((p) => p.name === n && !p.missing));
    if (missing.length) throw new Error(`Part ${missing.join(', ')} が ${SLIDES_DIR}/${topic}/deck/ にありません`);
    parts = parts.filter((p) => only.includes(p.name));
  }
  if (icons) await prepIcons(iconNames(parts.filter((p) => !p.missing).map((p) => fs.readFileSync(p.file, 'utf8')).join('\n')));
  const L = makeLib(config, { icons, canon, canonMissing });
  // Part numbers from the order of deck.json "parts" (listParts): L.no() is this Part's, L.no('plan') another's.
  // A missing Part keeps its number, so the numbers do not move when it is written later.
  const numbers = new Map(all.filter((p) => p.id).map((p) => [p.id, p.no]));
  L.no = (id) => {
    const key = id ?? L.partId;
    if (!key) throw new Error(`L.no() は、deck.json の parts で { "file": "${L.part}", "part": "<id>" } と番号を持つ Part の中で使います`);
    if (!numbers.has(key)) throw new Error(`L.no('${key}'): deck.json の parts に part「${key}」がありません(${[...numbers.keys()].join(', ') || 'part を持つ項目なし'})`);
    return numbers.get(key);
  };
  const map = [];
  for (const p of parts) {
    if (p.missing) {
      map.push({ part: p.name, file: posix(p.rel), from: L.slides.length + 1, to: L.slides.length, slides: 0, section: null, missing: true });
      continue;
    }
    L.part = p.name;
    L.partId = p.id;
    const from = L.slides.length + 1;
    const mod = await import(pathToFileURL(p.file).href);
    if (typeof mod.default !== 'function') throw new Error(`${p.rel} は export default (L) => { … } の形にします`);
    await mod.default(L);
    const mine = L.slides.slice(from - 1);
    map.push({ part: p.name, file: posix(p.rel), from, to: L.slides.length, slides: mine.length, section: mine.find((s) => s.section)?.section || null });
  }
  L.finish?.(); // what needs the whole deck: the Part map on each divider (its dots follow the number of Parts)
  return { topic, config, parts, L, map, canonMissing: [...canonMissing] };
}

const len = (s) => [...String(s || '')].length;

/** Everything a reader sees or hears on one slide, as one string (for expression checks). */
export function slideText(rec) {
  return [rec.title, rec.lead, ...rec.texts.map((t) => t.text), ...rec.tables.flat(2), ...Object.values(rec.refs || {}), rec.notes].filter(Boolean).join('\n');
}

/**
 * Structural problems that need no PowerPoint: long titles, missing evidence lines, missing speaker notes.
 * Returns [{ severity, code, part, n, title, message }].
 */
export function findProblems(slides, config = {}) {
  const out = [];
  const LAYOUT = layoutFrom();
  const titleMax = config.titleMax || LAYOUT.titleMax;
  const leadMax = config.leadMax || LAYOUT.leadMax;
  const notesMin = config.notesMin ?? 150;
  const notesMax = config.notesMax ?? 600;
  const refMax = config.refMax || 70;
  const add = (severity, code, rec, message) => out.push({ severity, code, part: rec.part, n: rec.n, title: rec.title, message });
  for (const rec of slides) {
    const body = rec.kind === 'content' || rec.kind === 'divider';
    if (body && len(rec.title) > titleMax) add('error', 'SL3', rec, `題が ${len(rec.title)} 字です(${titleMax} 字まで。超えると 2 行に折り返します)`);
    if (rec.kind === 'content' && !rec.title.trim()) add('error', 'SL3', rec, '題がありません');
    if (rec.lead && len(rec.lead) > leadMax) add('warning', 'SL3', rec, `リードが ${len(rec.lead)} 字です(${leadMax} 字まで。折り返すと下の表や図に重なります)`);
    if (rec.kind === 'content' && !(rec.refs && Object.keys(rec.refs).length)) add('error', 'SL4', rec, '根拠の行(refs)がありません。正本の章・節を書きます');
    for (const [label, v] of Object.entries(rec.refs || {})) if (len(v) > refMax) add('warning', 'SL4', rec, `根拠の行「${label}」が ${len(v)} 字です(${refMax} 字程度まで。残りは発表者ノートの末尾へ)`);
    if (body && !(rec.notes && rec.notes.trim())) add('error', 'SL5', rec, '発表者ノートがありません');
    else if (rec.kind === 'content' && (len(rec.notes) < notesMin || len(rec.notes) > notesMax)) add('warning', 'SL5', rec, `発表者ノートが ${len(rec.notes)} 字です(目安は ${notesMin}〜${notesMax} 字。読むだけで発表できる量にします)`);
    if (rec.kind === 'raw') add('warning', 'SL10', rec, 'pres.addSlide を直接呼んでいます。L.cover / L.divider / L.content / L.closing を使います');
  }
  return out;
}

/** Slide map as text: which slide numbers belong to which Part file, and every title. */
export function slideMapText(map, slides) {
  const head = map.map((m) => `${m.part}\t${m.slides ? `${m.from}-${m.to}` : '-'}\t${m.missing ? '未作成' : m.slides}`);
  const titles = slides.map((s) => `S${s.n}\t${s.part}\t${s.kind}\t${s.title}`);
  return `${head.join('\n')}\n\n${titles.join('\n')}\n`;
}

export function outDir(topic) {
  const d = abs(`${OUT_DIR}/${topic}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
}
