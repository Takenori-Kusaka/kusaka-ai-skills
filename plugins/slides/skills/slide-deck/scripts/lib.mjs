// スライド(付録)を組み立てる共通の道具。題材の Part ファイル(slides/<題材>/deck/pNN.mjs)は、
// ここにあるヘルパーだけでスライドを書きます。pptxgenjs を直接呼びません(単純な図形の s.addShape は例外)。
//
//   import { makeLib, prepIcons } from './lib.mjs';
//   const L = makeLib(config);            // config は slides/<題材>/deck.json
//   L.section('Part 1 …'); L.divider(…); const s = L.content('題', { lead, tag, notes, refs }); L.table(s, …);
//
// 見た目の正本は kusaka-brand の brand/08-slides.md(BDR-0006 改訂 2)と brand/09-calm.md。値は brand/dist/tokens.flat.json の
// slide.* と color.* から読みます(値を写して埋め込みません)。色の文法はキービジュアルと同じです:
//   地は全スライド生成り / 囲み・注記・札は象牙 / 藍の塗りは図の機械・AI の箱だけ / 丹(human.500)の塗りは人が判定する箱だけ
//   (人の記号を添え、生成りの文字は太字 18pt 以上) / 千歳緑 = 成立 / 黄土 = 注意・暫定 / 弁柄 = 禁止 / 墨 = 本文と補足
// 表紙・扉・最終ページも藍の全面・柱・帯を使いません。丹を強調や注意に使いません。純白と純黒、斜体も使いません(check.mjs の SL6)。
//
// 配置の数値(L.LAYOUT)は slide.* のトークンから読みます(layoutFrom)。references/authoring.md の表はキーと意味だけを書くので、キーを変えたら表も直します。
// 名乗りの行・リンク・作成者は、題材の deck.json の author から読みます(道具に人の値を持たない)。

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Where things are. The tools may live in the repository that uses them (.claude/skills/slide-deck/scripts/) or
// in a plugin outside it, so nothing is resolved from this file's own location except the bundled policies.
//   ROOT         the repository that holds slides/ and brand/: --root=<dir>, else SLIDES_ROOT, else the current directory
//   TOKENS_PATH  the copy of the brand tokens, relative to ROOT: SLIDES_TOKENS, else brand/dist/tokens.flat.json
//   npm packages (pptxgenjs, jszip, react, react-dom, react-icons, sharp) are resolved from ROOT/node_modules
const rootArg = process.argv.find((a) => a.startsWith('--root='));
export const ROOT = path.resolve(rootArg ? rootArg.slice('--root='.length) : process.env.SLIDES_ROOT || process.cwd());
export const TOKENS_PATH = process.env.SLIDES_TOKENS || 'brand/dist/tokens.flat.json';
export const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const requireFromRoot = createRequire(path.join(ROOT, 'package.json'));
const require = requireFromRoot;

/** AI disclosure on the cover (one sentence where the reader sees it first; no tool names). */
export const AI_DISCLOSURE = 'この資料は、生成AIを使って作成し、筆者が内容を確認・修正したうえで公開しています。';

let tokenCache = null;
export function loadTokens(file = path.join(ROOT, TOKENS_PATH)) {
  if (!tokenCache || tokenCache.file !== file) tokenCache = { file, data: JSON.parse(fs.readFileSync(file, 'utf8')) };
  return tokenCache.data;
}

function tokenNumber(name, tokens) {
  const v = tokens[name];
  if (typeof v !== 'number') throw new Error(`brand token ${name} is missing or not a number`);
  return v;
}

/**
 * Slide geometry in inches (LAYOUT_WIDE), from the brand's slide.* tokens. The box heights (titleH, leadH, refsH)
 * are this tool's own and not brand values. Part files read it as L.LAYOUT.
 */
export function layoutFrom(tokens = loadTokens()) {
  const t = (name) => tokenNumber(name, tokens);
  return Object.freeze({
    W: t('slide.canvas.width'),
    H: t('slide.canvas.height'),
    x: t('slide.grid.marginX'),
    w: t('slide.grid.contentWidth'),
    titleY: t('slide.zone.titleY'),
    titleH: 0.68,
    leadY: t('slide.zone.leadY'),
    leadH: 0.5,
    bodyTop: t('slide.zone.bodyTop'),
    bodyTopNoLead: t('slide.zone.bodyTopNoLead'),
    bodyBottom: t('slide.zone.bodyBottom'),
    refsY: t('slide.zone.refsY'),
    refsH: 0.38,
    footerY: t('slide.zone.footerY'),
    titleMax: t('slide.density.titleChars'),
    leadMax: t('slide.density.leadChars'),
    minFont: t('slide.fontSize.min'),
  });
}

/**
 * Fonts. Headings and body use the brand's heading face (slide text is figure text). The code face of the brand is
 * not installed with Windows, and PowerPoint renders with installed faces only, so code uses a face that ships with
 * Windows. It is Consolas, not BIZ UDGothic: in the 1600x900 images that qa.ps1 writes (the ones the reader checks
 * and that slide hosts show at a similar size), the underscore of BIZ UDGothic is not visible at code sizes
 * (tool_name reads as "tool name"), so a reader cannot copy the code. Japanese in code falls back to the theme's
 * East Asian face. A deck may override any of them in deck.json ("fonts"); qa.ps1 reports faces
 * that are not installed.
 */
export function defaultFonts(tokens = loadTokens()) {
  const [face] = tokens['font.family.heading'] || [];
  if (typeof face !== 'string') throw new Error('brand token font.family.heading is missing');
  return { head: face, body: face, mono: 'Consolas' };
}

/** The person the deck speaks for, from deck.json "author": { line, name, links: [{ label, url }] }. name goes to the pptx properties. */
export function authorOf(config) {
  const a = config.author;
  if (!a || typeof a.line !== 'string' || !a.line) throw new Error('deck.json に author.line(最終ページと表紙の名乗りの行)がありません');
  return { line: a.line, links: Array.isArray(a.links) ? a.links : [] };
}

/** Brand token -> 6-digit upper-case hex without '#', the form pptxgenjs expects. */
export function tokenHex(name, tokens = loadTokens()) {
  const v = tokens[name];
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new Error(`brand token ${name} is missing or not a colour`);
  return v.slice(1).toUpperCase();
}

/**
 * Semantic palette (hex). Every value comes from the brand tokens: the slide roles from slide.color.*
 * (brand/08-slides.md 4.2), the other meanings (success, warn, danger, tints) from color.*.
 */
export function brandPalette(tokens = loadTokens()) {
  const t = (n) => tokenHex(n, tokens);
  return {
    // slide roles (slide.color.*)
    ground: t('slide.color.ground'), // every slide's ground (paper.100)
    paper: t('slide.color.ground'), // the ground, and the text on machine / human faces
    card: t('slide.color.enclosure'), // enclosures, notes, cards (paper.200)
    title: t('slide.color.title'),
    lead: t('slide.color.lead'),
    ink: t('slide.color.text'), // body text (never pure black)
    chrome: t('slide.color.chrome'), // kicker, refs line, footer, signature
    muted: t('slide.color.chrome'),
    rule: t('slide.color.rule'),
    line: t('slide.color.rule'),
    headText: t('slide.color.tableHeadText'),
    headRule: t('slide.color.tableHeadRule'),
    machine: t('slide.color.machineFace'), // machine / AI faces, headings
    machineLine: t('slide.color.machineLine'), // thin frame of a container (ai.300)
    human: t('slide.color.humanFace'), // where a person judges. Nothing else.
    humanFace: t('slide.color.humanFace'),
    humanText: t('slide.color.humanText'),
    humanMark: t('slide.color.humanMark'),
    ring: t('slide.color.ring'), // dotted ring of the outer frame (ink.300)
    gate: t('slide.color.gate'), // gates on the ring and the Part map dots
    // other meanings (color.*)
    codeBg: t('color.paper.300'),
    faint: t('color.ink.300'), // supporting lines
    machineMid: t('color.ai.500'),
    machineSoft: t('color.ai.100'),
    link: t('color.ai.700'),
    humanSoft: t('color.human.100'),
    success: t('color.growth.700'),
    successSoft: t('color.growth.100'),
    warn: t('color.warn.600'),
    warnText: t('color.warn.700'),
    warnSoft: t('color.warn.100'),
    danger: t('color.danger.face'),
    dangerText: t('color.danger.text'),
  };
}

/** Colours that mean "a person touches this". check.mjs lists every use so a human can confirm the meaning. */
export function humanHexes(tokens = loadTokens()) {
  return Object.entries(tokens)
    .filter(([k, v]) => /^color\.(human\.|surface\.human$|brand\.accent)/.test(k) && typeof v === 'string')
    .map(([, v]) => v.slice(1).toUpperCase());
}

/** All brand colour values (hex, upper-case, no '#'). Hex literals outside this set are off-brand. */
export function brandHexes(tokens = loadTokens()) {
  return new Set(Object.values(tokens).filter((v) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)).map((v) => v.slice(1).toUpperCase()));
}

/** PowerPoint theme (colour scheme slots and fonts). theme.mjs writes it into ppt/theme/theme1.xml. */
export function brandTheme(fonts = defaultFonts(), tokens = loadTokens()) {
  const P = brandPalette(tokens);
  return {
    name: 'Kusaka Brand',
    headFontFace: fonts.head,
    bodyFontFace: fonts.body,
    colors: {
      dk1: P.ink, lt1: P.paper, dk2: P.machine, lt2: P.card,
      accent1: P.machine, accent2: P.human, accent3: P.danger, accent4: P.success,
      accent5: P.muted, accent6: P.warn, hlink: P.link, folHlink: P.muted,
    },
  };
}

/**
 * Note kinds. The colour carries meaning, so the set is closed:
 *   key 要点(藍) / warn 注意(黄土) / provisional 暫定・未検証(黄土) / danger 禁止・差し戻し(弁柄)
 *   add 補足(墨) / human 人が判定する(丹) / ok 成立(千歳緑)
 * tip and decide are accepted as aliases so that Part files ported from the guide decks keep working.
 */
// rule = left rule colour, fill = face, text = label colour (AA on the face). No icons: the label word carries
// the meaning together with the colour (brand/08-slides.md 6.2; BDR-0005 does not use external icon sets).
export const NOTE_KINDS = Object.freeze({
  key: { icon: 'MdLightbulb', rule: 'machine', fill: 'card', text: 'machine', label: '要点' },
  warn: { icon: 'MdWarning', rule: 'warn', fill: 'card', text: 'warnText', label: '注意' },
  provisional: { icon: 'MdHourglassEmpty', rule: 'warn', fill: 'card', text: 'warnText', label: '暫定・未検証' },
  danger: { icon: 'MdBlock', rule: 'dangerText', fill: 'card', text: 'dangerText', label: '禁止' },
  add: { icon: 'MdLibraryAdd', rule: 'faint', fill: 'card', text: 'chrome', label: '補足' },
  human: { icon: 'MdPerson', rule: 'humanMark', fill: 'card', text: 'humanText', label: '人が判定する' },
  ok: { icon: 'MdCheckCircle', rule: 'success', fill: 'card', text: 'success', label: '成立' },
});
const NOTE_ALIASES = { tip: 'key', decide: 'human' };
export function noteKind(kind) {
  const k = NOTE_KINDS[NOTE_ALIASES[kind] || kind];
  if (!k) throw new Error(`unknown note kind "${kind}" (use one of: ${Object.keys(NOTE_KINDS).join(', ')})`);
  return k;
}

const BOX_INSET = 4; // pt (0.06in): pptxgenjs reads margin in points, so 0.06 put the text on the frame

/** Box kinds for diagrams: fill / line / text colour by meaning. */
const BOX_KINDS = {
  machine: { fill: 'machine', color: 'paper' },
  human: { fill: 'human', color: 'paper', person: true }, // human.500 face: paper text bold 18pt or larger (brand/01 3)
  humanSoft: { fill: 'card', line: 'humanMark', color: 'ink', person: true },
  success: { fill: 'success', color: 'paper' },
  soft: { fill: 'card', color: 'ink' },
  machineSoft: { fill: 'card', line: 'machineLine', color: 'ink' },
  outline: { fill: 'paper', line: 'faint', color: 'ink' },
};

const ICONS = {};
const PLACEHOLDER_PNG = 'image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** Icon names a set of Part sources uses ('MdXxx' literals), plus the ones the note kinds need. */
export function iconNames(sources = '') {
  const found = String(sources).match(/'Md[A-Za-z0-9]+'/g) || [];
  return [...new Set([...found.map((s) => s.slice(1, -1)), ...Object.values(NOTE_KINDS).map((k) => k.icon)])].sort();
}

/**
 * Rasterise react-icons (Material) into PNG data URIs, in the paper colour and the machine colour.
 * react / react-icons / sharp are loaded lazily: check.mjs runs without them (it never renders icons).
 */
export async function prepIcons(names, tokens = loadTokens()) {
  const React = require('react');
  const ReactDOMServer = require('react-dom/server');
  const sharp = require('sharp');
  const md = require('react-icons/md');
  const P = brandPalette(tokens);
  for (const n of names) {
    const Comp = md[n];
    if (!Comp) throw new Error(`Unknown icon ${n} (react-icons/md)`);
    for (const col of [P.paper, P.machine]) {
      const key = `${n}:${col}`;
      if (ICONS[key]) continue;
      const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { size: 256, color: `#${col}` }));
      const buf = await sharp(Buffer.from(svg)).resize(256, 256).png().toBuffer();
      ICONS[key] = `image/png;base64,${buf.toString('base64')}`;
    }
  }
}

/**
 * Rough width of a line of text in inches (full-width characters 1 em, the rest 0.55 em). Used to lay out the
 * divider and the closing slide before PowerPoint measures anything; qa.ps1 is the real check.
 */
export function textWidth(text, pt) {
  let em = 0;
  for (const ch of String(text || '')) em += ch.codePointAt(0) < 0x2000 || (ch >= '\uff61' && ch <= '\uff9f') ? 0.55 : 1;
  return (em * pt) / 72;
}
/** Lines a text takes in a box w inches wide (at least 1). */
export const textLines = (text, pt, w) => Math.max(1, Math.ceil(textWidth(text, pt) / w - 0.02));

/**
 * How sentences are set: line pitch, space between items, smallest size (brand/08-slides.md 3.3, tokens slide.text.*).
 * deck.json "text" overrides a value; null switches it off. Returns null when nothing is to be set (all three are off,
 * or the copy of the tokens has no slide.text.*): texts are then passed on untouched, as before these values existed.
 */
export function textSetting(tokens = loadTokens(), over = {}) {
  const keys = ['sentenceChars', 'lineMultiple', 'itemGap', 'sentenceMin'];
  const given = Object.entries(over || {}).filter(([k]) => k !== '//');
  for (const [k, v] of given) {
    if (!keys.includes(k)) throw new Error(`deck.json の text に、使えないキーがあります: ${k}(使えるのは ${keys.join(', ')})`);
    if (!(typeof v === 'number' && v > 0) && !(v === null && k !== 'sentenceChars')) throw new Error(`deck.json の text.${k} は、0 より大きい数${k === 'sentenceChars' ? '' : 'か null'} にします: ${JSON.stringify(v)}`);
  }
  if (typeof tokens['slide.text.lineMultiple'] !== 'number') {
    if (given.some(([, v]) => v !== null)) console.warn('deck.json の text は使われません: ブランドのトークンの写しに slide.text.* がありません(kusaka-brand 0.3.0 以降の写しにします)');
    return null;
  }
  const set = Object.fromEntries(keys.map((k) => [k, over && over[k] !== undefined ? over[k] : tokenNumber(`slide.text.${k}`, tokens)]));
  return set.lineMultiple || set.itemGap || set.sentenceMin ? set : null;
}

// A remark under a figure or a table, not body text: ※, *, 注:, 注1), (注), 出典:, 参考文献 , Source: (the word, then a colon, a bracket or a space)
const NOTE_LIKE = /^[(（]?\s*(※|\*|(注\s*[0-9０-９]*|注記|出典|参考(文献)?|Source)([:：.)）\s]))/;
const wideLen = (t) => [...String(t).replace(/\s/g, '')].reduce((n, c) => n + (c.codePointAt(0) < 0x2000 ? 0.5 : 1), 0);

/**
 * Fill the values of textSetting() into one text (a string or runs). Returns [text, options]. A larger value given by
 * the caller stays. Short labels are left alone, except that several lines in one box get the same line pitch.
 * keepSize: only the line pitch and the space between items (tables, boxes of a figure, text outside the content slides).
 * keepGap: no space between items either (a step of a flow: its name and its description are not two items).
 */
export function setSentences(text, o, set, { base = 14, keepSize = false, keepGap = false } = {}) {
  if (!set) return [text, o];
  const opt = { ...o };
  let runs = (Array.isArray(text) ? text : [text]).map((r) => (r && typeof r === 'object' ? { ...r, options: { ...(r.options || {}) } } : { text: String(r ?? ''), options: {} }));
  const size = opt.fontSize || base;
  runs.forEach((r) => { if (typeof r.text === 'string') r.text = r.text.replace(/\r\n?/g, '\n'); });
  const last = runs[runs.length - 1];
  if (last && typeof last.text === 'string') last.text = last.text.replace(/\n+$/, ''); // no empty line at the foot
  const breaks = runs.some((r) => typeof r.text === 'string' && r.text.includes('\n'));
  // A line break inside a text stays in the same paragraph (<a:br/>), so no item gap is put into a sentence. Items are
  // made by breakLine, by a bullet on the run, or by the lines of a text whose box is bulleted.
  if (breaks) {
    runs = runs.flatMap((r) => (typeof r.text !== 'string' || !r.text.includes('\n') ? [r] : r.text.split('\n').map((line, i, all) => {
      const options = { ...r.options };
      const more = i < all.length - 1;
      if (opt.bullet) { options.bullet = options.bullet ?? opt.bullet; if (more) options.breakLine = true; }
      else {
        if (i) { options.softBreakBefore = true; delete options.bullet; } // pptxgenjs starts a paragraph at every bullet
        if (more) delete options.breakLine;
      }
      return { ...r, text: line || ' ', options };
    })));
  }
  const paras = [[]];
  runs.forEach((r) => {
    if (r.options.bullet && paras[paras.length - 1].length) paras.push([]); // a bullet run starts a paragraph
    paras[paras.length - 1].push(r);
    if (r.options.breakLine) paras.push([]);
  });
  const list = paras.filter((p) => p.length).map((p) => {
    const t = p.map((r) => (typeof r.text === 'string' ? r.text : '')).join('');
    return { p, sentence: wideLen(t) >= set.sentenceChars, note: NOTE_LIKE.test(t.trim()), size: p[0].options.fontSize || size, head: p.every((r) => r.options.bold ?? opt.bold) };
  });
  const wide = (m) => Math.max(m || 0, set.lineMultiple);
  if (!list.some((x) => x.sentence)) {
    if (!set.lineMultiple || opt.lineSpacing || (list.length < 2 && !breaks)) return [text, o];
    return [breaks ? runs : text, { ...opt, lineSpacingMultiple: wide(opt.lineSpacingMultiple) }];
  }
  if (set.lineMultiple && !opt.lineSpacing) {
    opt.lineSpacingMultiple = wide(opt.lineSpacingMultiple);
    runs.forEach((r) => { if (r.options.lineSpacingMultiple) r.options.lineSpacingMultiple = wide(r.options.lineSpacingMultiple); });
  }
  if (set.sentenceMin && !keepSize) {
    // Items that were one size stay one size: a short item next to a long one is raised with it.
    const look = (x) => `${x.size}|${!!x.head}`; // a heading of the same size is not one of the items
    const raised = new Set(list.filter((x) => x.sentence && !x.note).map(look));
    list.filter((x) => !x.note && raised.has(look(x))).forEach((x) => x.p.forEach((r) => { if ((r.options.fontSize || size) < set.sentenceMin) r.options.fontSize = set.sentenceMin; }));
  }
  if (set.itemGap && !keepGap) {
    list.forEach((x, i) => {
      const next = list[i + 1];
      if (!next || x.size !== next.size || !!x.head !== !!next.head) return; // a heading and its text are not two items
      const after = Math.ceil((x.p[0].options.fontSize || size) * set.itemGap);
      x.p.forEach((r) => { r.options.paraSpaceAfter = Math.max(r.options.paraSpaceAfter || 0, opt.paraSpaceAfter || 0, after); });
    });
  }
  return [runs, opt];
}

function flatten(text) {
  if (text == null) return '';
  if (typeof text === 'string') return text;
  if (Array.isArray(text)) {
    let out = '';
    for (const r of text) {
      const o = (r && typeof r === 'object' && r.options) || {};
      if (o.bullet && out && !out.endsWith('\n')) out += '\n'; // a bullet run starts a new paragraph
      out += typeof r === 'string' ? r : String(r?.text ?? '');
      if (o.breakLine) out += '\n';
    }
    return out.trim();
  }
  return String(text.text ?? '');
}

/**
 * deck.json "coverFigure": the condensed key visual on the cover and the closing slide. The tool owns the shape;
 * the topic names the four steps of the inner loop, clockwise from the top-left, and their kinds.
 *   { "steps": [{ "t": "仕様承認", "kind": "human" }, …4], "gates": 3 }   (absent: no figure, the title runs full width)
 */
export function checkCoverFigure(fig) {
  if (fig == null) return null;
  const steps = fig.steps;
  if (!Array.isArray(steps) || steps.length !== 4) throw new Error('deck.json の coverFigure.steps は 4 つの工程にします(左上から時計回り)');
  for (const st of steps) {
    if (!st || typeof st.t !== 'string' || !st.t.trim()) throw new Error('deck.json の coverFigure.steps の各工程に t(名前)を書きます');
    if (st.kind !== 'human' && st.kind !== 'machine') throw new Error(`deck.json の coverFigure.steps の kind は human か machine にします(受け取った値: ${st.kind})`);
  }
  const gates = fig.gates ?? 3;
  if (!Number.isInteger(gates) || gates < 0 || gates > 3) throw new Error('deck.json の coverFigure.gates は 0〜3 にします');
  return { steps: steps.map((st) => ({ t: st.t, kind: st.kind })), gates };
}

/**
 * Fill {canon.<key>} in the string values of deck.json from meta.json "canon", so that the date and version
 * of the source document are written once (meta.mjs --set canon.<key>=…) and the footer and cover follow.
 * An empty or unknown key is left visible as 〔canon.<key> 未記入〕 and listed in missing.
 */
export function fillCanon(value, canon, missing = new Set()) {
  if (typeof value === 'string') {
    return value.replace(/\{canon\.([A-Za-z]+)\}/g, (_, k) => {
      const v = canon?.[k];
      if (v === undefined || v === null || v === '') { missing.add(k); return `〔canon.${k} 未記入〕`; }
      return String(v);
    });
  }
  if (Array.isArray(value)) return value.map((v) => fillCanon(v, canon, missing));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === '//' ? v : fillCanon(v, canon, missing)]));
  return value;
}

/**
 * @param {object} config deck.json of the topic: { title, subtitle, subject, author: { line, name, links }, footer, refs: [{key,label,color}], stages: [..]|null, titleMax, fonts, signature, coverFigure }
 * @param {object} [opt] { icons: false } skips icon images (structure-only build for check.mjs and text.mjs).
 *   { canon, canonMissing } the meta.json "canon" for L.canon / L.fill, and a Set that collects keys left empty
 */
export function makeLib(config = {}, opt = {}) {
  const tokens = loadTokens();
  const P = brandPalette(tokens);
  const LAYOUT = layoutFrom(tokens);
  const fonts = Object.assign(defaultFonts(tokens), config.fonts || {});
  const theme = brandTheme(fonts, tokens);
  const setting = textSetting(tokens, config.text);
  const useIcons = opt.icons !== false;

  const pptxgen = require('pptxgenjs');
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5
  pres.theme = { headFontFace: theme.headFontFace, bodyFontFace: theme.bodyFontFace };
  pres.title = config.title || '';
  // subtitle: a string, or an array of lines (deck.json cannot hold a raw line break; the array is the one way to break it)
  const subLines = (v) => (Array.isArray(v) ? v.map(String).join('\n') : v);
  pres.subject = config.subject || (Array.isArray(config.subtitle) ? config.subtitle.join(' ') : config.subtitle) || '';
  pres.author = config.author?.name || '';
  const C = pres.SchemeColor;
  const SH = pres.shapes;
  const MONO = fonts.mono;
  // Semantic colours for Part files. Scheme colours where the theme has a slot, brand hex for tints.
  const K = {
    paper: C.background1, card: C.background2, ink: C.text1, muted: C.accent5,
    machine: C.accent1, human: C.accent2, danger: C.accent3, success: C.accent4, warn: C.accent6,
    line: P.line, faint: P.faint, codeBg: P.codeBg, link: P.link,
    machineSoft: P.machineSoft, machineMid: P.machineMid, humanSoft: P.humanSoft, humanText: P.humanText,
    successSoft: P.successSoft, warnSoft: P.warnSoft, warnText: P.warnText, dangerText: P.dangerText,
    chrome: P.chrome, lead: P.lead, rule: P.rule, humanFace: P.humanFace, humanMark: P.humanMark, machineLine: P.machineLine,
    ring: P.ring, gate: P.gate,
  };
  const FS = { // slide.fontSize.* (pt)
    coverTitle: tokens['slide.fontSize.coverTitle'], dividerNumber: tokens['slide.fontSize.dividerNumber'],
    dividerTitle: tokens['slide.fontSize.dividerTitle'], title: tokens['slide.fontSize.title'], lead: tokens['slide.fontSize.lead'],
    body: tokens['slide.fontSize.body'], note: tokens['slide.fontSize.note'], table: tokens['slide.fontSize.table'],
    label: tokens['slide.fontSize.label'], kicker: tokens['slide.fontSize.kicker'], chrome: tokens['slide.fontSize.chrome'],
  };
  const HUMAN_MIN_PT = tokens['slide.fontSize.onHumanFaceMin']; // paper text on human.500: bold, this size or larger
  for (const [k, v] of Object.entries(FS)) if (typeof v !== 'number') throw new Error(`brand token slide.fontSize.${k} is missing`);
  if (typeof HUMAN_MIN_PT !== 'number') throw new Error('brand token slide.fontSize.onHumanFaceMin is missing');
  // Hex for places that do not take scheme colours (chart series, arrows). Scheme slot names are kept
  // (accent1..6) so that Part files ported from the guide decks resolve, now to brand colours.
  const HEX = Object.assign({}, theme.colors, P);
  const refKinds = Array.isArray(config.refs) && config.refs.length ? config.refs : [{ key: 'src', label: '出典', color: 'machine' }];
  const stages = Array.isArray(config.stages) && config.stages.length ? config.stages : null;
  const footer = config.footer || config.title || '';
  const { x: X, w: WB } = LAYOUT;

  // Per-topic identity (deck.json): the monospaced signature line and the condensed key visual of the cover.
  const signature = config.signature ? String(config.signature) : '';
  const coverFigure = checkCoverFigure(config.coverFigure);
  pres.defineSlideMaster({ title: 'COVER', background: { color: P.ground }, objects: [] });
  pres.defineSlideMaster({
    title: 'SECTION', background: { color: P.ground },
    objects: [
      { placeholder: { options: { name: 'title', type: 'title', x: 0.9, y: 3.0, w: 6.4, h: 1.3, fontSize: FS.dividerTitle, bold: true, color: P.title, valign: 'top', align: 'left', margin: 0 }, text: '' } },
    ],
    slideNumber: { x: 11.9, y: LAYOUT.footerY, w: 0.8, h: 0.3, margin: 0, valign: 'middle', fontSize: FS.chrome, color: P.chrome, align: 'right' },
  });
  pres.defineSlideMaster({
    title: 'CONTENT', background: { color: P.ground },
    objects: [
      { placeholder: { options: { name: 'title', type: 'title', x: X, y: LAYOUT.titleY, w: WB, h: LAYOUT.titleH, fontSize: FS.title, bold: true, color: P.title, align: 'left', valign: 'middle', margin: 0 }, text: '' } },
      { line: { x: X, y: 6.56, w: WB, h: 0, line: { color: P.rule, width: 0.75 } } },
      { text: { text: footer, options: { x: X, y: LAYOUT.footerY, w: 8.2, h: 0.3, fontSize: FS.chrome, color: P.chrome, margin: 0 } } },
      ...(signature ? [{ text: { text: signature, options: { x: 8.9, y: LAYOUT.footerY, w: 2.9, h: 0.3, fontSize: FS.chrome, fontFace: MONO, color: P.chrome, align: 'right', margin: 0 } } }] : []),
    ],
    slideNumber: { x: 11.9, y: LAYOUT.footerY, w: 0.8, h: 0.3, margin: 0, valign: 'middle', fontSize: FS.chrome, color: P.chrome, align: 'right' },
  });
  pres.defineSlideMaster({ title: 'CLOSING', background: { color: P.ground }, objects: [] });

  let curSection = null;
  let role = 'body';
  let helper = null; // the outermost helper (L.table, L.note, …) that is drawing, so SL15 can say which part of the face is long
  const withRole = (r, fn) => { const prev = role; role = r; try { return fn(); } finally { role = prev; } };

  const L = { pres, C, SH, K, HEX, MONO, MUTED: P.muted, BORDER: P.line, LAYOUT, FS, HUMAN_MIN_PT, config, theme, fonts, slides: [], part: null };
  // The source document's fields (meta.json "canon"). A Part prints them with L.fill('{canon.version}・{canon.confirmedAt} 時点'),
  // the same form as deck.json, so the date and version are written once in meta.json.
  L.canon = Object.freeze({ ...(opt.canon || {}) });
  L.fill = (text) => fillCanon(text, L.canon, opt.canonMissing);

  const setCell = (c) => {
    const cell = c && typeof c === 'object' && !Array.isArray(c) ? c : { text: c, options: {} };
    const [text, options] = setSentences(cell.text, cell.options || {}, setting, { base: FS.table, keepSize: true });
    return { ...cell, text: Array.isArray(text) && text.length === 1 && !Array.isArray(cell.text) ? text[0].text : text, options };
  };

  // Every slide records its text so that text.mjs and check.mjs can read the deck without PowerPoint.
  const rawAddSlide = pres.addSlide.bind(pres);
  const newSlide = (masterName, kind, title) => {
    const s = rawAddSlide({ masterName, sectionTitle: curSection || undefined });
    const rec = { n: L.slides.length + 1, part: L.part, section: curSection, kind, title: title || '', lead: null, tag: null, stages: null, refs: null, notes: null, texts: [], tables: [], images: 0, built: [] };
    const addText = s.addText.bind(s);
    s.addText = (text, o = {}) => {
      if (!(o && o.placeholder === 'title')) { const t = flatten(text); if (t) rec.texts.push({ role, text: t, h: helper }); }
      // Left as given: placeholders, the lines around the body (kicker, refs, crumb: by role), and what a helper marks
      // keepType (code, credit, signature, URL, licence, disclosure). The smallest size is for the body of content
      // slides only (brand/08 3.3); the cover, dividers, the last page and keepSize texts get the line pitch.
      const { keepType, keepSize, keepGap, ...rest } = o || {};
      if (keepType || rest.placeholder || ['tag', 'refs', 'crumb', 'kicker'].includes(role)) return addText(text, rest);
      return addText(...setSentences(text, rest, setting, { keepGap, keepSize: keepSize || role !== 'body' || !['content', 'raw'].includes(kind) }));
    };
    const addTable = s.addTable.bind(s);
    s.addTable = (rows, o) => { rec.tables.push(rows.map((r) => r.map((c) => flatten(c && typeof c === 'object' && !Array.isArray(c) ? c.text : c)))); return addTable(setting ? rows.map((r) => r.map(setCell)) : rows, o); };
    const addNotes = s.addNotes.bind(s);
    s.addNotes = (n) => { rec.notes = rec.notes ? `${rec.notes}\n${n}` : String(n); return addNotes(n); };
    const addImage = s.addImage.bind(s);
    s.addImage = (o) => { rec.images += 1; return addImage(o); };
    s.rec = rec;
    L.slides.push(rec);
    return s;
  };
  // Part files that call pres.addSlide directly are recorded too (kind "raw").
  pres.addSlide = (o = {}) => newSlide(o.masterName || 'CONTENT', 'raw', '');

  const sections = []; // every Part in build order (L.section), for the Part map on the dividers
  L.section = (title) => { pres.addSection({ title }); curSection = title; sections.push(title); };

  L.T = (s, text, o = {}) => {
    s.addText(text, Object.assign({ isTextBox: true, fontSize: 14, color: C.text1, margin: 0.04, valign: 'top', lang: 'ja-JP' }, o));
  };

  // Evidence line on the slide foot. Labels come from deck.json ("refs"), so each topic names its own kinds of basis.
  L.refs = (s, r) => {
    const unknown = Object.keys(r).filter((k) => !refKinds.some((d) => d.key === k));
    if (unknown.length) throw new Error(`unknown refs key(s) ${unknown.join(', ')} on "${s.rec?.title || ''}" (deck.json defines: ${refKinds.map((d) => d.key).join(', ')})`);
    const used = refKinds.filter((d) => r[d.key]);
    if (s.rec) s.rec.refs = Object.fromEntries(used.map((d) => [d.label, String(r[d.key])]));
    let x = X;
    const w = (WB - (used.length - 1) * 0.12) / Math.max(1, used.length);
    withRole('refs', () => used.forEach((d) => {
      // The label is a word, not a colour: ink bold label, chrome text. 10.5pt is the floor (no shrink).
      s.addText([{ text: `${d.label}  `, options: { bold: true, color: P.ink } }, { text: String(r[d.key]), options: { color: P.chrome } }],
        { isTextBox: true, x, y: LAYOUT.refsY, w, h: LAYOUT.refsH, fontSize: FS.chrome, margin: 0, valign: 'top', lang: 'ja-JP', lineSpacingMultiple: 0.95 });
      x += w + 0.12;
    }));
  };

  // items: string | [boldPrefix, rest]; returns text runs
  L.runs = (items, o = {}) => {
    const out = [];
    const bullet = o.bullet === undefined ? true : o.bullet;
    items.forEach((it, i) => {
      const last = i === items.length - 1;
      const pOpt = { bullet: bullet ? { indent: 14 } : false, paraSpaceAfter: o.space === undefined ? 6 : o.space };
      if (o.color) pOpt.color = o.color;
      if (Array.isArray(it)) {
        out.push({ text: it[0], options: Object.assign({}, pOpt, { bold: true, color: o.boldColor || o.color || C.text1 }) });
        out.push({ text: it[1], options: { breakLine: !last, color: o.color || C.text1 } });
      } else {
        out.push({ text: it, options: Object.assign({}, pOpt, { breakLine: !last }) });
      }
    });
    return out;
  };

  L.bullets = (s, items, o) => {
    L.T(s, L.runs(items, o), Object.assign({ fontSize: 14 }, o, { bullet: undefined, space: undefined, boldColor: undefined }));
  };

  // color: a K.* value (default machine). The glyph is drawn in the paper colour, or in the machine colour when dark is true.
  // The glyph alone in the machine colour, no coloured disc (a disc is a second, louder shape).
  // color and dark are accepted and ignored so that existing calls keep working.
  L.icon = (s, name, x, y, d) => {
    const p = d * 0.08;
    const data = useIcons ? ICONS[`${name}:${P.machine}`] : PLACEHOLDER_PNG;
    if (!data) throw new Error(`icon ${name} was not prepared (prepIcons)`);
    s.addImage({ data, x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, altText: `${name.replace(/^Md/, '')} icon` });
    if (s.rec) s.rec.images -= 1; // icons are decoration, not figures
  };

  // The person mark of the key visuals (brand/05 R9: one set of own line symbols). d is the height in inches.
  L.person = (s, x, y, d, color) => {
    const head = d * 0.42, bodyW = d * 0.78, bodyH = d * 0.42;
    s.addShape(SH.OVAL, { x: x + (bodyW - head) / 2, y, w: head, h: head, fill: { color }, line: { color, width: 0 }, objectName: 'person-head' });
    s.addShape(SH.ROUND_2_SAME_RECTANGLE, { x, y: y + d - bodyH, w: bodyW, h: bodyH, fill: { color }, line: { color, width: 0 }, objectName: 'person-body' });
  };

  // The condensed key visual: four steps in a clockwise loop inside the dotted ring of the outer frame.
  // fig = { steps: [{ t, kind: 'human' | 'machine' }] x4 (clockwise from top-left), gates: 3 } ; box = { x, y, w, h }
  L.loop = (s, fig, b) => {
    const ring = P.ring, ink = P.gate;
    s.addShape(SH.ROUNDED_RECTANGLE, { x: b.x, y: b.y, w: b.w, h: b.h, rectRadius: b.h / 2, fill: { type: 'none' }, line: { color: ring, width: Math.max(2, b.h * 1.1), dashType: 'sysDot' }, objectName: 'loop-ring' });
    const gw = b.w * 0.33, gh = b.h * 0.24, gx = b.w * 0.1, gy = b.h * 0.08;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const pos = [[cx - gx / 2 - gw, cy - gy / 2 - gh], [cx + gx / 2, cy - gy / 2 - gh], [cx + gx / 2, cy + gy / 2], [cx - gx / 2 - gw, cy + gy / 2]];
    fig.steps.forEach((st, i) => {
      const [x, y] = pos[i];
      const human = st.kind === 'human';
      const face = human ? P.humanFace : P.machine;
      s.addShape(SH.ROUNDED_RECTANGLE, { x, y, w: gw, h: gh, rectRadius: 0.08, fill: { color: face }, line: { color: face, width: 0 }, objectName: `loop-${st.kind}` });
      const icon = gh * 0.3;
      if (human) L.person(s, x + (gw - icon * 0.78) / 2, y + gh * 0.1, icon, P.paper);
      if (fig.labels !== false) s.addText(st.t, { x, y: y + (human ? gh * 0.38 : 0), w: gw, h: gh * (human ? 0.58 : 1), color: P.paper, bold: true, fontSize: HUMAN_MIN_PT, align: 'center', valign: 'middle', margin: 0, lang: 'ja-JP', fit: 'none' });
    });
    const a = Math.max(1.5, b.h * 0.9); // arrows, clockwise
    L.arrow(s, pos[0][0] + gw + 0.03, pos[0][1] + gh / 2, gx - 0.06, 'r', ink, a);
    L.arrow(s, pos[1][0] + gw / 2, pos[1][1] + gh + 0.03, gy - 0.06, 'd', ink, a);
    L.arrow(s, pos[2][0] - 0.03, pos[2][1] + gh / 2, gx - 0.06, 'l', ink, a);
    L.arrow(s, pos[3][0] + gw / 2, pos[3][1] - 0.03, gy - 0.06, 'u', ink, a);
    // gates on the ring (the outer frame's milestones): rings of the machine colour
    const r = Math.max(0.06, b.h * 0.022);
    [[cx, b.y], [b.x + b.w * 0.86, b.y + b.h * 0.17], [b.x + b.w * 0.86, b.y + b.h * 0.83]].slice(0, fig.gates ?? 3).forEach(([gx_, gy_], i) =>
      s.addShape(SH.OVAL, { x: gx_ - r, y: gy_ - r, w: 2 * r, h: 2 * r, fill: { color: P.ground }, line: { color: ink, width: Math.max(1.25, b.h * 0.6) }, objectName: `loop-gate-${i}` }));
  };

  // Breadcrumb: where this slide sits in the whole. Drawn only when deck.json defines "stages".
  L.crumb = (s, act) => {
    if (!act || !stages) return;
    if (s.rec) s.rec.stages = act.map((i) => stages[i]);
    const x0 = X + WB - stages.length * 0.87 + 0.04;
    withRole('crumb', () => stages.forEach((t, i) => {
      const on = act.includes(i);
      s.addText(t, { shape: SH.ROUNDED_RECTANGLE, rectRadius: 0.14, x: x0 + i * 0.87, y: 0.18, w: 0.83, h: 0.28, fill: { color: on ? K.machine : K.card }, line: { color: on ? K.machine : K.card }, fontSize: 10, bold: on, color: on ? K.paper : P.muted, align: 'center', valign: 'middle', margin: 0, lang: 'ja-JP', objectName: `stage-${i}` });
    }));
  };

  L.content = (title, o = {}) => {
    const s = newSlide('CONTENT', 'content', title);
    s.addText(title, { placeholder: 'title', lang: 'ja-JP' });
    L.crumb(s, o.stages);
    // Kicker: where this slide sits (Part, then the tag such as the chapter). Plain text, no pill.
    if (o.tag) s.rec.tag = o.tag;
    // A tag that only repeats the Part ("Part 3 QA の仕事" under "Part 3 QA の仕事:…") is not printed twice.
    const partNo = (t) => (String(t || '').match(/^part\s*\d+/i) || [''])[0].toLowerCase().replace(/\s+/g, '');
    const dup = o.tag && curSection && (curSection.includes(o.tag) || (partNo(o.tag) && partNo(o.tag) === partNo(curSection)));
    const kick = [curSection, dup ? null : o.tag].filter(Boolean).join('　｜　');
    if (kick) withRole('tag', () => L.T(s, kick, { x: X, y: 0.3, w: WB, h: 0.28, fontSize: FS.kicker, bold: true, color: P.chrome, charSpacing: 1, valign: 'middle', margin: 0 }));
    if (o.lead) {
      s.rec.lead = o.lead;
      // The lead is not a second title: regular weight, ink, one step smaller.
      withRole('lead', () => L.T(s, o.lead, { x: X, y: LAYOUT.leadY, w: WB, h: LAYOUT.leadH, fontSize: FS.lead, color: P.lead, valign: 'middle', margin: 0 }));
    }
    if (o.refs) L.refs(s, o.refs);
    if (o.src) { s.rec.refs = Object.assign(s.rec.refs || {}, { 出典: o.src }); withRole('refs', () => L.T(s, `出典: ${o.src}`, { x: X, y: LAYOUT.refsY, w: WB, h: 0.32, fontSize: FS.chrome, color: P.chrome, valign: 'top', margin: 0 })); }
    if (o.notes) s.addNotes(o.notes);
    return s;
  };

  // Divider (brand/08 5): paper ground, no faces. The Part number is the largest mark (ai.800 type), the conclusion
  // under the title, the questions on a thin rule, and at the foot the Part map drawn as the gate dots of the
  // key visuals (fig-two-layer / fig-gates): rings joined by a line, only the current Part filled.
  const dividers = [];
  L.divider = (no, title, sub, qs, notes) => {
    const s = newSlide('SECTION', 'divider', title);
    const num = String(no).replace(/^part\s*/i, '');
    withRole('kicker', () => L.T(s, 'PART', { x: 0.9, y: 1.0, w: 3, h: 0.35, fontSize: 14, fontFace: MONO, bold: true, color: P.chrome, charSpacing: 6, margin: 0, valign: 'middle' }));
    L.T(s, num, { x: 0.9, y: 1.3, w: 4, h: 1.6, fontSize: FS.dividerNumber, bold: true, color: P.title, margin: 0, valign: 'top' });
    s.addText(title, { placeholder: 'title', lang: 'ja-JP' });
    // The title placeholder holds two lines; the conclusion follows the title's last line.
    const subY = textLines(title, FS.dividerTitle, 6.4) > 1 ? 4.4 : 3.8;
    L.T(s, sub, { x: 0.9, y: subY, w: 6.4, h: 5.6 - subY, fontSize: FS.lead, color: P.lead, margin: 0, lineSpacingMultiple: 1.15 });
    s.addShape(SH.LINE, { x: 7.55, y: 1.35, w: 0, h: 4.25, line: { color: P.title, width: 1.25 } });
    L.T(s, 'この Part で答える問い', { x: 7.8, y: 1.35, w: 4.9, h: 0.35, fontSize: FS.label, bold: true, color: P.chrome, margin: 0, valign: 'middle' });
    const qRuns = [];
    (qs || []).forEach((q, i) => {
      qRuns.push({ text: `${i + 1}　`, options: { bold: true, color: P.title, paraSpaceAfter: 16, indentLevel: 0 } });
      qRuns.push({ text: q, options: { color: P.ink, breakLine: i < qs.length - 1 } });
    });
    L.T(s, qRuns, { x: 7.8, y: 1.9, w: 4.9, h: 3.7, fontSize: 17, margin: 0 });
    dividers.push({ s, num, title, section: curSection });
    if (notes) s.addNotes(notes);
    return s;
  };

  // Draw what needs the whole deck: the Part map on each divider. assemble() calls this once, after the last Part.
  // The dots are the sections named "Part N" (L.section), numbered N, so a Part without a divider (an opening
  // Part 0) still has its place and a section without a Part number (a main deck "本編 …") is left out.
  // A deck without "Part N" sections maps its dividers instead.
  L.finish = () => {
    if (dividers.length < 1) return;
    const partNum = (t) => (String(t || '').match(/^part\s*(\d+)/i) || [])[1];
    const partSections = sections.filter((t, i) => partNum(t) && sections.indexOf(t) === i);
    const useSections = partSections.length > 0;
    const parts = useSections
      ? partSections.map((t) => ({ key: t, num: partNum(t) }))
      : dividers.map((d) => ({ key: d, num: d.num }));
    const n = parts.length;
    if (n < 2) return;
    const x0 = 1.0, x1 = 12.4, y = 6.25;
    const step = (x1 - x0) / (n - 1);
    dividers.forEach((d) => {
      const cur = parts.findIndex((p) => p.key === (useSections ? d.section : d));
      withRole('crumb', () => L.T(d.s, `全体の中の位置(全 ${n} Part)`, { x: 0.9, y: 5.7, w: 6, h: 0.3, fontSize: FS.chrome, color: P.chrome, margin: 0, valign: 'middle' }));
      d.s.addShape(SH.LINE, { x: x0, y, w: x1 - x0, h: 0, line: { color: P.ring, width: 1.5 }, objectName: 'part-map-line' });
      withRole('crumb', () => parts.forEach((o, i) => {
        const on = i === cur, cx = x0 + i * step, r = on ? 0.15 : 0.09;
        d.s.addShape(SH.OVAL, { x: cx - r, y: y - r, w: 2 * r, h: 2 * r, fill: { color: on ? P.gate : P.ground }, line: { color: P.gate, width: on ? 0 : 1.75 }, objectName: `part-map-${i}` });
        d.s.addText(o.num, { x: cx - 0.3, y: y + 0.2, w: 0.6, h: 0.3, fontSize: on ? 13 : FS.chrome, bold: on, color: on ? P.title : P.chrome, align: 'center', valign: 'top', margin: 0, lang: 'ja-JP' });
      }));
    });
  };

  // Cover. o: { kicker, title, subtitle, lines: [..], date, disclosure, notes }. subtitle defaults to deck.json (write it there only). The AI disclosure is printed unless disclosure is false.
  L.cover = (o = {}) => {
    const title = o.title || config.title || '';
    const s = newSlide('COVER', 'cover', title);
    // Cover (brand/08 5): the key visual moved to 16:9. Left: the title in the "A ── B" form of the key visuals
    // (ai.800 type), the edition facts. Right: the condensed loop (config.coverFigure). Foot: the author line and
    // the monospaced signature line (brand/06 3). No faces other than the machine and human boxes.
    const fig = coverFigure;
    const lw = fig ? 6.4 : 11.8;
    if (o.kicker) L.T(s, o.kicker, { x: 0.9, y: 1.0, w: lw, h: 0.35, fontSize: 14, fontFace: MONO, bold: true, color: P.link, charSpacing: 6, margin: 0, valign: 'middle' });
    L.T(s, title, { x: 0.9, y: 1.4, w: lw, h: 1.0, fontSize: FS.coverTitle, bold: true, color: P.title, margin: 0, valign: 'middle' });
    const sub = subLines(o.subtitle === undefined ? config.subtitle : o.subtitle);
    if (sub) L.T(s, [{ text: '── ', options: { color: P.title, bold: true } }, { text: sub, options: { color: P.lead } }], { x: 0.9, y: 2.45, w: lw, h: 0.95, fontSize: 18, margin: 0, valign: 'top', lineSpacingMultiple: 1.1 });
    (o.lines || []).forEach((t, i) => L.T(s, t, { x: 0.9, y: 3.65 + i * 0.6, w: lw, h: 0.55, fontSize: 12, color: i === 0 ? P.ink : P.chrome, margin: 0, valign: 'top' }));
    if (fig) L.loop(s, fig, { x: 7.7, y: 0.95, w: 5.0, h: 4.4 });
    s.addShape(SH.LINE, { x: 0.9, y: 5.95, w: 11.8, h: 0, line: { color: P.rule, width: 0.75 } });
    L.T(s, authorOf(config).line, { keepType: true, x: 0.9, y: 6.12, w: 7, h: 0.45, fontSize: 18, bold: true, color: P.ink, margin: 0, valign: 'middle' });
    if (signature) L.T(s, signature, { keepType: true, x: 8.2, y: 6.12, w: 4.5, h: 0.45, fontSize: FS.chrome, fontFace: MONO, color: P.chrome, margin: 0, valign: 'middle', align: 'right' });
    if (o.date) L.T(s, o.date, { x: 8.2, y: 6.55, w: 4.5, h: 0.3, fontSize: 12, color: P.ink, margin: 0, valign: 'middle', align: 'right' });
    const disclosure = o.disclosure === undefined ? AI_DISCLOSURE : o.disclosure;
    if (disclosure) L.T(s, disclosure, { keepType: true, x: 0.9, y: 6.7, w: 11.8, h: 0.32, fontSize: FS.chrome, color: P.chrome, margin: 0, valign: 'middle' });
    if (o.notes) s.addNotes(o.notes);
    return s;
  };

  // Last page (brand: the author line and at most three links). o: { title, lines: [..], links: [{label,url}], license, notes }
  L.closing = (o = {}) => {
    const author = authorOf(config);
    const links = o.links || author.links;
    if (links.length > 3) throw new Error('the closing slide takes at most three links (brand identity rule)');
    const s = newSlide('CLOSING', 'closing', o.title || '');
    // Closing (brand/08 5): the pair of the cover. Paper ground; the conclusion; a thin rule; the author line, three links
    // and the licence; the condensed loop again, small and without labels (its meaning was given on the cover).
    const fig = coverFigure;
    if (o.title) L.T(s, o.title, { x: 0.9, y: 0.9, w: 11.8, h: 0.8, fontSize: FS.title, bold: true, color: P.title, margin: 0, valign: 'middle' });
    const lines = o.lines || [];
    lines.forEach((t, i) => L.T(s, t, { x: 0.9, y: 1.95 + i * 0.5, w: 11.8, h: 0.45, fontSize: 15, color: P.ink, margin: 0, valign: 'middle' }));
    // Below the lines the page flows: rule, author line, links, licence. The rule sits under the last line (4.1 at most).
    const ruleY = Math.min(4.1, Math.max(3.2, 1.95 + lines.length * 0.5 + 0.25));
    s.addShape(SH.LINE, { x: 0.9, y: ruleY, w: 11.8, h: 0, line: { color: P.rule, width: 0.75 } });
    L.T(s, author.line, { keepType: true, x: 0.9, y: ruleY + 0.25, w: 8.5, h: 0.55, fontSize: 24, bold: true, color: P.ink, margin: 0, valign: 'middle' });
    // Label column as wide as the longest label (up to 2.6in; a longer label wraps to two lines), so that the URLs align.
    const lsz = 12;
    const lw = Math.min(2.6, Math.max(1.0, ...links.map((l) => textWidth(l.label, lsz) + 0.25)));
    const twoLine = links.some((l) => textWidth(l.label, lsz) + 0.25 > lw);
    const pitch = twoLine ? 0.5 : 0.38, lh = twoLine ? 0.46 : 0.34;
    const rw = fig ? 9.2 : 11.8;
    const linksY = ruleY + 0.95;
    links.forEach((l, i) => {
      L.T(s, l.label, { keepType: true, x: 0.9, y: linksY + i * pitch, w: lw - 0.15, h: lh, fontSize: lsz, bold: true, color: P.chrome, margin: 0, valign: 'middle' });
      L.T(s, [{ text: l.url, options: { color: K.link, hyperlink: { url: l.url } } }], { keepType: true, x: 0.9 + lw, y: linksY + i * pitch, w: rw - lw, h: lh, fontSize: 12, margin: 0, valign: 'middle' });
    });
    const licY = Math.max(6.3, linksY + links.length * pitch + 0.1);
    if (o.license) L.T(s, o.license, { keepType: true, x: 0.9, y: licY, w: rw, h: 7.15 - licY, fontSize: FS.chrome, color: P.chrome, margin: 0, valign: 'top' });
    if (fig) L.loop(s, Object.assign({}, fig, { labels: false }), { x: 10.25, y: 4.4, w: 2.45, h: 2.0 });
    if (signature) L.T(s, signature, { keepType: true, x: 9.6, y: 6.85, w: 3.1, h: 0.3, fontSize: FS.chrome, fontFace: MONO, color: P.chrome, margin: 0, valign: 'middle', align: 'right' });
    if (o.notes) s.addNotes(o.notes);
    return s;
  };

  L.card = (s, o) => {
    const { x, y, w, h } = o;
    const fill = o.fill || K.card;
    // The face alone groups (no outline), square corners with a small radius.
    s.addShape(SH.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.04, fill: { color: fill }, line: o.line ? { color: o.line, width: 0.75 } : { color: fill, width: 0 }, objectName: 'card' });
    let tx = x + 0.2;
    const top = y + (o.pad || 0.18);
    if (o.icon) { L.icon(s, o.icon, x + 0.2, top + 0.06, 0.4); tx = x + 0.72; }
    const th = o.titleH || 0.52;
    L.T(s, o.title, { x: tx, y: top, w: x + w - tx - 0.12, h: th, fontSize: o.titleSize || 16, bold: true, color: o.titleColor || C.text1, valign: 'middle', margin: 0 });
    if (o.body) {
      const by = top + th + 0.14;
      const isRuns = Array.isArray(o.body) && o.body[0] && typeof o.body[0] === 'object' && !Array.isArray(o.body[0]);
      const body = Array.isArray(o.body) && !isRuns ? L.runs(o.body, { space: 4 }) : o.body;
      L.T(s, body, { x: x + 0.2, y: by, w: w - 0.4, h: y + h - by - 0.12, fontSize: o.bodySize || 14, margin: 0, color: o.bodyColor || C.text1 });
    }
  };

  // kind: key / warn / provisional / danger / add / human / ok (NOTE_KINDS). o: { x, y, w, h, size, label, valign }
  L.note = (s, kind, text, o) => {
    const k = noteKind(kind);
    const { x, y, w, h } = o;
    // An ivory face without outline and a 0.06in rule on the left in the kind's colour. The label is a
    // word in the kind's text colour (meaning is carried by the word as well as the colour). No icon.
    const name = `note-${NOTE_ALIASES[kind] || kind}`;
    if (k.fill) s.addShape(SH.RECTANGLE, { x, y, w, h, fill: { color: K[k.fill] }, line: { color: K[k.fill], width: 0 }, objectName: name });
    s.addShape(SH.RECTANGLE, { x, y, w: 0.06, h, fill: { color: K[k.rule] }, line: { color: K[k.rule], width: 0 }, objectName: k.fill ? `${name}-rule` : name });
    const label = o.label !== undefined ? o.label : k.label;
    const body = Array.isArray(text) ? text : [{ text, options: {} }];
    L.T(s, (label ? [{ text: label, options: { bold: true, fontSize: FS.label, color: K[k.text], breakLine: true } }] : []).concat(body), { x: x + 0.26, y: y + 0.07, w: w - 0.4, h: h - 0.12, fontSize: o.size || FS.note, color: P.ink, margin: 0, valign: o.valign || 'top', paraSpaceAfter: 1 });
  };

  // rows[0] = header. o: { x, y, w, colW, fontSize, rowH, headFill, firstBold, colColor }
  L.table = (s, rows, o) => {
    const fs_ = o.fontSize || 12;
    const data = rows.map((r, ri) => r.map((c, ci) => {
      // Horizontal rules only (brand/08 6.1). The header is not filled: ink bold on paper over a machine-colour rule.
      // Body rows are separated by hairlines; no zebra, no vertical lines. (headFill is accepted and ignored.)
      const none = { type: 'none' };
      const opt = { fontSize: fs_, valign: 'middle', lang: 'ja-JP', margin: [0.04, 0.1, 0.04, 0.1] };
      if (ri === 0) Object.assign(opt, { bold: true, color: P.headText, fill: { color: P.ground }, border: [none, none, { type: 'solid', pt: 1.75, color: P.headRule }, none] });
      else {
        Object.assign(opt, { color: P.ink, fill: { color: P.ground }, border: [none, none, { type: 'solid', pt: 0.75, color: P.rule }, none] });
        if (ci === 0 && o.firstBold !== false) opt.bold = true;
        if (o.colColor && o.colColor[ci]) opt.color = o.colColor[ci];
      }
      if (c && typeof c === 'object' && !Array.isArray(c)) return { text: c.text, options: Object.assign(opt, c.options || {}) };
      return { text: c, options: opt };
    }));
    const t = { x: o.x, y: o.y, w: o.w, colW: o.colW, autoPage: false };
    if (o.rowH) t.rowH = o.rowH;
    s.addTable(data, t);
  };

  // o.kind: machine (default) / human / humanSoft / success / soft / machineSoft / outline. fill, lineColor and color override the kind.
  L.box = (s, text, o) => {
    const bk = BOX_KINDS[o.kind || 'machine'];
    if (!bk) throw new Error(`unknown box kind "${o.kind}" (use one of: ${Object.keys(BOX_KINDS).join(', ')})`);
    const fill = o.fill || K[bk.fill];
    const lineColor = o.lineColor || (bk.line ? K[bk.line] : fill);
    const rest = Object.assign({}, o);
    delete rest.kind; delete rest.lineColor;
    // transparency belongs to the fill; left at the top level it would make the text transparent too
    const size = o.kind === 'human' ? Math.max(o.fontSize || 16, HUMAN_MIN_PT) : o.fontSize || 14; // paper text on human.500: bold 18pt+
    s.addText(text, Object.assign({ lang: 'ja-JP', shape: SH.ROUNDED_RECTANGLE, rectRadius: 0.08, line: { color: lineColor, width: 1 }, color: o.color || K[bk.color], bold: o.kind === 'human' || o.bold === undefined ? true : o.bold, align: o.align || 'center', valign: 'middle', margin: BOX_INSET }, rest, { keepSize: true, fontSize: size, transparency: undefined, fill: { color: fill, transparency: o.transparency || 0 } },
      // keep the text clear of the person mark: a right inset as wide as the mark (margins in pt: left, right, bottom, top)
      bk.person ? { margin: ((m) => [m, m + 22, m, m])(typeof o.margin === 'number' ? o.margin : BOX_INSET) } : {}));
    if (bk.person) L.person(s, o.x + o.w - 0.3, o.y + o.h - 0.3, 0.2, bk.fill === 'human' ? P.paper : P.humanMark); // the mark sits on top of the face
  };

  // straight arrows; dir: r, l, d, u. color is hex (HEX.*)
  L.arrow = (s, x, y, len, dir, color, w) => {
    const line = { color: color || P.muted, width: w || 1.75, endArrowType: 'triangle' };
    if (dir === 'r') s.addShape(SH.LINE, { x, y, w: len, h: 0, line });
    if (dir === 'l') s.addShape(SH.LINE, { x: x - len, y, w: len, h: 0, line, flipH: true });
    if (dir === 'd') s.addShape(SH.LINE, { x, y, w: 0, h: len, line });
    if (dir === 'u') s.addShape(SH.LINE, { x, y: y - len, w: 0, h: len, line, flipV: true });
  };

  // horizontal process: steps [{ t, d, kind, fill, tc }]. kind as in L.box (human = a person does this step)
  L.flow = (s, steps, o) => {
    const n = steps.length, gap = o.gap || 0.38;
    const bw = (o.w - gap * (n - 1)) / n;
    steps.forEach((st, i) => {
      const x = o.x + i * (bw + gap);
      const bk = BOX_KINDS[st.kind || o.kind || 'machine'];
      if (!bk) throw new Error(`unknown flow step kind "${st.kind || o.kind}"`);
      const fill = st.fill || o.fill || K[bk.fill];
      s.addShape(SH.ROUNDED_RECTANGLE, { x, y: o.y, w: bw, h: o.h, rectRadius: 0.08, fill: { color: fill, transparency: st.tr || 0 }, line: { color: bk.line ? K[bk.line] : fill }, objectName: 'flow-step' });
      const tc = st.tc || K[bk.color];
      const onHuman = (st.kind || o.kind) === 'human'; // paper text on human.500: bold 18pt or larger
      const tr = [{ text: st.t, options: { bold: true, fontSize: onHuman ? Math.max(o.tSize || 15, HUMAN_MIN_PT) : o.tSize || 15, color: tc, breakLine: !!st.d } }];
      if (st.d) tr.push({ text: st.d, options: { fontSize: onHuman ? Math.max(o.dSize || 12, HUMAN_MIN_PT) : o.dSize || 12, bold: onHuman, color: tc } });
      if (bk.person) L.person(s, x + bw - 0.27, o.y + o.h - 0.27, 0.19, bk.fill === 'human' ? P.paper : P.humanMark);
      L.T(s, tr, { keepSize: true, keepGap: true, x: x + 0.08, y: o.y + 0.08, w: bw - 0.16 - (bk.person ? 0.22 : 0), h: o.h - 0.16, align: o.align || 'center', valign: o.valign || 'middle', margin: 0, paraSpaceAfter: 4 });
      if (i < n - 1) L.arrow(s, x + bw + 0.05, o.y + o.h / 2, gap - 0.1, 'r', o.arrowColor);
    });
  };

  L.stat = (s, o) => {
    L.T(s, o.value, { x: o.x, y: o.y, w: o.w, h: o.vh || 0.95, fontSize: o.size || 44, bold: true, color: o.color || K.machine, margin: 0, valign: 'bottom', align: o.align || 'left' });
    L.T(s, o.label, { keepSize: true, x: o.x, y: o.y + (o.vh || 0.95) + 0.05, w: o.w, h: o.lh || 0.7, fontSize: o.lsize || 13, color: C.text1, margin: 0, align: o.align || 'left' });
  };

  L.bar = (s, o) => {
    const opts = {
      x: o.x, y: o.y, w: o.w, h: o.h, barDir: o.dir || 'col', chartColors: o.colors || [P.machine],
      showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 12, dataLabelFontFace: '+mn-lt', dataLabelColor: P.ink,
      catAxisLabelFontFace: '+mn-lt', catAxisLabelFontSize: 12, catAxisLabelColor: P.ink,
      valAxisLabelFontFace: '+mn-lt', valAxisLabelFontSize: 10, valAxisLabelColor: P.muted,
      valGridLine: { color: P.line, size: 0.5 }, catGridLine: { style: 'none' },
      showLegend: !!o.legend, legendPos: 'b', legendFontFace: '+mn-lt', legendFontSize: 11, legendColor: P.ink,
      showTitle: !!o.title, title: o.title, titleFontFace: '+mn-lt', titleFontSize: 13, titleColor: P.ink,
      barGapWidthPct: 60,
    };
    if (o.max !== undefined) opts.valAxisMaxVal = o.max;
    if (o.min !== undefined) opts.valAxisMinVal = o.min;
    if (o.fmt) opts.dataLabelFormatCode = o.fmt;
    const series = o.series || [{ name: o.name || 'value', labels: o.labels, values: o.values }];
    s.addChart(pres.charts.BAR, series, opts);
  };

  // line chart: series [{ name, labels, values }]
  L.line = (s, o) => {
    s.addChart(pres.charts.LINE, o.series, {
      x: o.x, y: o.y, w: o.w, h: o.h, chartColors: o.colors || [P.machine, P.machineMid, P.muted],
      lineSize: 2, lineDataSymbol: 'circle', lineDataSymbolSize: 7, showValue: !!o.showValue, dataLabelFormatCode: o.fmt || '0%', dataLabelPosition: 't',
      dataLabelFontFace: '+mn-lt', dataLabelFontSize: 11, dataLabelColor: P.ink,
      catAxisLabelFontFace: '+mn-lt', catAxisLabelFontSize: 12, catAxisLabelColor: P.ink, catAxisTitle: o.catTitle, showCatAxisTitle: !!o.catTitle,
      catAxisTitleFontFace: '+mn-lt', catAxisTitleFontSize: 11, catAxisTitleColor: P.muted,
      valAxisLabelFontFace: '+mn-lt', valAxisLabelFontSize: 10, valAxisLabelColor: P.muted, valAxisMinVal: o.min === undefined ? 0 : o.min, valAxisMaxVal: o.max === undefined ? 1 : o.max,
      valAxisLabelFormatCode: o.fmt || '0%', valGridLine: { color: P.line, size: 0.5 }, catGridLine: { style: 'none' },
      showLegend: true, legendPos: 'b', legendFontFace: '+mn-lt', legendFontSize: 11, legendColor: P.ink,
      showTitle: !!o.title, title: o.title, titleFontFace: '+mn-lt', titleFontSize: 13, titleColor: P.ink,
    });
  };

  L.code = (s, code, o) => {
    s.addShape(SH.ROUNDED_RECTANGLE, { x: o.x, y: o.y, w: o.w, h: o.h, rectRadius: 0.06, fill: { color: K.codeBg }, line: { color: K.line }, objectName: 'code' });
    L.T(s, code, { keepType: true, x: o.x + 0.15, y: o.y + 0.1, w: o.w - 0.3, h: o.h - 0.2, fontFace: MONO, fontSize: o.fontSize || 11, color: C.text1, margin: 0 });
  };

  // A figure that already exists in the repository (for example images/<topic>/*.png). path is repository-relative.
  // o: { x, y, w, h, alt, credit }. Say where the figure comes from in credit or in the refs line.
  L.image = (s, relPath, o) => {
    const p = path.join(ROOT, relPath);
    if (!fs.existsSync(p)) throw new Error(`image not found: ${relPath}`);
    s.addImage({ path: p, x: o.x, y: o.y, w: o.w, h: o.h, altText: o.alt || '', sizing: { type: 'contain', w: o.w, h: o.h } });
    if (o.credit) L.T(s, o.credit, { keepType: true, x: o.x, y: o.y + o.h + 0.03, w: o.w, h: 0.26, fontSize: FS.chrome, color: P.chrome, margin: 0, valign: 'middle' });
  };

  // Record which helpers the Part file called to build each slide: rec.built = [{ h, w, size, n, chars }].
  // check.mjs reads it for the density of the face (SL15) and for the variety of layouts (SL16).
  // Only calls made by the Part file are recorded; calls a helper makes to another helper are not.
  const plain = (v) => (v == null ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.map(plain).join('') : typeof v === 'object' ? plain(v.text) : String(v));
  const longest = (v) => Math.max(0, ...(Array.isArray(v) && v.every((i) => typeof i === 'string' || Array.isArray(i)) ? v.map(plain) : plain(v).split('\n')).map((t) => [...t.replace(/\s+/g, '')].length));
  const widest = (v) => Math.max(0, ...(Array.isArray(v) && v.every((i) => typeof i === 'string' || Array.isArray(i)) ? v.map(plain) : [plain(v)]).map(wideLen));
  const setAt = (size, text) => (setting && setting.sentenceMin && widest(text) >= setting.sentenceChars ? Math.max(size, setting.sentenceMin) : size); // the size it is really set in
  const MEASURE = {
    T: (text, o = {}) => ({ w: o.w, size: o.keepType || o.keepSize || NOTE_LIKE.test(plain(text).trim()) ? o.fontSize || FS.body || 14 : setAt(o.fontSize || FS.body || 14, text), chars: longest(text) }),
    note: (kind, text, o = {}) => ({ w: (o.w || 0) - 0.4, size: setAt(o.size || FS.note || 13, text), chars: longest(text) }),
    bullets: (items, o = {}) => ({ w: o.w, size: setAt(o.fontSize || 14, items), n: items.length, chars: longest(items) }),
    card: (o = {}) => ({ w: (o.w || 0) - 0.4, size: setAt(o.bodySize || 14, o.body), chars: longest(o.body) }),
    flow: (steps) => ({ n: steps.length }),
  };
  let depth = 0;
  for (const h of ['T', 'note', 'bullets', 'card', 'table', 'flow', 'box', 'arrow', 'stat', 'bar', 'line', 'code', 'image', 'loop']) {
    const fn = L[h];
    L[h] = (s, ...a) => {
      const top = depth === 0;
      if (top && s && s.rec) s.rec.built.push({ h, ...(MEASURE[h] ? MEASURE[h](...a) : {}) });
      const prev = helper;
      if (top) helper = h;
      depth += 1;
      try { return fn(s, ...a); } finally { depth -= 1; helper = prev; }
    };
  }
  for (const h of ['content', 'divider', 'cover', 'closing', 'finish', 'refs', 'crumb']) {
    const fn = L[h];
    if (typeof fn !== 'function') continue;
    L[h] = (...a) => { depth += 1; try { return fn(...a); } finally { depth -= 1; } };
  }

  return L;
}
