// スライドごとの文(題・リード・本文・表・根拠の行・発表者ノート)を 1 つのファイルに書き出す。
// 正本との照合(references/factcheck.md)と、原稿の検査の入力になります。
//
//   node <scripts>/text.mjs <題材> [--part pNN[,pMM]] [--out <path>]     原稿(Part ファイル)から
//   node <scripts>/text.mjs <題材> --pptx <path> [--out <path>]          組み立てた pptx から
//
// 出力先は .tmp/slides/<題材>/deck_text.md(コミットしません)。原稿から作るときは PowerPoint も画像の依存も要りません。
// pptx から作るのは、組み立てた結果(書き出す現物)に原稿と同じ文が入っているかを確かめたいときです。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, requireFromRoot as require } from './lib.mjs';
import { cli, helpIfAsked, assertTopic, assemble, outDir } from './deck.mjs';

const one = (s) => String(s).replace(/\s*\n\s*/g, ' / ').trim();

/** Records from lib.mjs (L.slides) -> Markdown. */
export function renderText(slides) {
  const out = [];
  for (const s of slides) {
    out.push('', `## S${s.n} [${s.part || '-'}] ${s.kind === 'content' ? '' : `(${s.kind}) `}${s.title}`);
    if (s.tag) out.push(`TAG: ${s.tag}`);
    if (s.stages) out.push(`STAGES: ${s.stages.join(' / ')}`);
    if (s.lead) out.push(`LEAD: ${one(s.lead)}`);
    for (const t of s.texts) if (t.role === 'body') out.push(`- ${one(t.text)}`);
    for (const table of s.tables) for (const row of table) out.push(`  | ${row.map(one).join(' | ')} |`);
    for (const [label, v] of Object.entries(s.refs || {})) out.push(`REFS ${label}: ${one(v)}`);
    if (s.notes) out.push(`NOTE: ${one(s.notes)}`);
  }
  return `${out.join('\n').trim()}\n`;
}

const unescapeXml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const paragraphs = (xml) => [...xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>|<a:p\/>/g)].map((m) => [...(m[1] || '').matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => unescapeXml(t[1])).join('')).filter((t) => t.trim());

/** Text of a built pptx, slide by slide: shapes, table cells and speaker notes. */
export async function pptxText(file) {
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const out = [];
  for (const name of names) {
    const n = Number(name.match(/slide(\d+)\.xml$/)[1]);
    const xml = await zip.file(name).async('string');
    const texts = [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>|<a:tc[ >][\s\S]*?<\/a:tc>/g)].map((m) => paragraphs(m[0]).join(' / ')).filter(Boolean);
    let notes = '';
    const rels = zip.file(`ppt/slides/_rels/slide${n}.xml.rels`);
    const target = rels && /Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/.exec(await rels.async('string'));
    if (target) {
      const nx = await zip.file(`ppt/notesSlides/${target[1]}`).async('string');
      // the notes page also holds the slide-number placeholder; keep the body placeholder only
      const body = [...nx.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map((m) => m[0]).find((sp) => /type="body"/.test(sp));
      notes = body ? paragraphs(body).join(' ') : '';
    }
    out.push({ n, texts, notes });
  }
  return out;
}

export function renderPptxText(slides) {
  const out = [];
  for (const s of slides) {
    out.push('', `## S${s.n}`);
    for (const t of s.texts) out.push(`- ${t}`);
    if (s.notes) out.push(`NOTE: ${s.notes}`);
  }
  return `${out.join('\n').trim()}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  helpIfAsked('使い方: node text.mjs <題材> [--part pNN[,pMM]] [--out <path>]\n        node text.mjs <題材> --pptx <path> [--out <path>]\nスライドごとの文(題・リード・本文・表・根拠の行・発表者ノート)を .tmp/slides/<題材>/deck_text.md に書きます。--pptx は、組み立てた pptx から読みます。');
  const args = cli(process.argv.slice(2), ['part', 'out', 'pptx']);
  try {
    const topic = assertTopic(args.positional[0]);
    const resolve = (p) => (path.isAbsolute(p) ? p : path.join(ROOT, p));
    let text;
    let count;
    if (args.values.has('pptx')) {
      const slides = await pptxText(resolve(args.values.get('pptx')));
      text = renderPptxText(slides);
      count = slides.length;
    } else {
      const only = args.values.has('part') ? args.values.get('part').split(',').filter(Boolean) : null;
      const { L } = await assemble(topic, { only, icons: false });
      text = renderText(L.slides);
      count = L.slides.length;
    }
    const out = args.values.has('out') ? resolve(args.values.get('out')) : path.join(outDir(topic), args.values.has('pptx') ? 'deck_text.pptx.md' : 'deck_text.md');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, text, 'utf8');
    console.log(`wrote ${path.relative(ROOT, out).split(path.sep).join('/')} (slides ${count})`);
  } catch (e) {
    console.error(`✖ ${e.message}`);
    process.exit(1);
  }
}
