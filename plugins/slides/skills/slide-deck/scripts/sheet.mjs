// 全枚の画像を、1 枚の縮小一覧(コンタクトシート)にする。型の偏り(SL16)、密度、主役の位置を、全体で見るため。
//
//   node <scripts>/sheet.mjs <題材> [--from qa|export] [--cols 6] [--width 320]
//
// 入力は qa.ps1 の画像(.tmp/slides/<題材>/qa/*.png。既定)か、export.ps1 の画像(--from export: export/png/*.png)。
// 出力は .tmp/slides/<題材>/sheet.png(縮小を並べた 1 枚。各枚の左上に「S番号 Part-順」)と、
// sheet.html(同じ並びに題を添えたページ。ブラウザで開く)。どちらもコミットしない。
// 画像を縮めるのに sharp を使う(build.mjs と pick.mjs と同じ依存)。題は slidemap.txt(build.mjs が書く)から読む。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, requireFromRoot as require } from './lib.mjs';
import { cli, helpIfAsked, assertTopic, OUT_DIR } from './deck.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** slidemap.txt -> Map(slide number -> { part, kind, title }). */
export function readSlideMap(file) {
  const out = new Map();
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^S(\d+)\t([^\t]+)\t([^\t]+)\t(.*)$/.exec(line);
    if (m) out.set(Number(m[1]), { part: m[2], kind: m[3], title: m[4] });
  }
  return out;
}

/** Slide images in order with their slide number: sNNN.png, sNNN_<part>-KK.png (qa.ps1), or <part>-KK.png (qa.ps1 -Part). */
export function slideImages(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .map((f) => {
      const m = /^s(\d{3,})(?:_([a-z0-9-]+)-(\d+))?\.png$/.exec(f) || /^()([a-z0-9-]+?)-(\d+)\.png$/.exec(f);
      return m ? { file: path.join(dir, f), name: f, n: m[1] ? Number(m[1]) : null, part: m[2] || null, k: m[3] ? Number(m[3]) : null } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a.n ?? 0) - (b.n ?? 0) || (a.part || '').localeCompare(b.part || '') || (a.k ?? 0) - (b.k ?? 0));
}

export async function contactSheet(topic, { from = 'qa', cols = 6, width = 320 } = {}) {
  const sharp = require('sharp');
  const base = path.join(ROOT, OUT_DIR, topic);
  const dir = from === 'export' ? path.join(base, 'export', 'png') : path.join(base, 'qa');
  const images = slideImages(dir);
  if (!images.length) throw new Error(`${path.relative(ROOT, dir).split(path.sep).join('/')} に画像がありません。${from === 'export' ? 'export.ps1' : 'qa.ps1(または run.mjs --qa)'} で書き出します`);
  const map = readSlideMap(path.join(base, 'slidemap.txt'));
  const first = await sharp(images[0].file).metadata();
  const h = Math.round((width * first.height) / first.width);
  const gap = 12, label = 22;
  const rows = Math.ceil(images.length / cols);
  const W = cols * width + (cols + 1) * gap;
  const H = rows * (h + label) + (rows + 1) * gap;
  const tiles = [];
  for (const [i, img] of images.entries()) {
    const x = gap + (i % cols) * (width + gap);
    const y = gap + Math.floor(i / cols) * (h + label + gap);
    const rec = img.n ? map.get(img.n) : null;
    img.label = [img.n ? `S${img.n}` : '', img.part ? `${img.part}-${String(img.k).padStart(2, '0')}` : rec?.part || ''].filter(Boolean).join('  ');
    img.title = rec?.title || '';
    // ASCII only on the image: the SVG renderer may lack a Japanese face. The titles go to sheet.html.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${label}"><text x="2" y="16" font-family="Consolas, monospace" font-size="14" fill="#333">${esc(img.label)}</text></svg>`;
    tiles.push({ input: Buffer.from(svg), left: x, top: y });
    tiles.push({ input: await sharp(img.file).resize({ width, height: h, fit: 'contain', background: '#ffffff' }).png().toBuffer(), left: x, top: y + label });
  }
  const png = path.join(base, 'sheet.png');
  await sharp({ create: { width: W, height: H, channels: 3, background: '#e6e6e6' } }).composite(tiles).png().toFile(png);
  const html = path.join(base, 'sheet.html');
  const rel = (f) => path.relative(base, f).split(path.sep).join('/');
  fs.writeFileSync(html, `<!doctype html>
<html lang="ja"><meta charset="utf-8"><title>${esc(topic)} 全枚の一覧</title>
<style>body{margin:16px;font-family:sans-serif;background:#eee}main{display:grid;grid-template-columns:repeat(${cols},1fr);gap:12px}
figure{margin:0;background:#fff;padding:6px}img{width:100%;display:block;border:1px solid #ccc}figcaption{font-size:12px;line-height:1.4;margin-top:4px}code{font-size:11px;color:#555}</style>
<h1>${esc(topic)}(${images.length} 枚)</h1>
<main>
${images.map((img) => `<figure><a href="${esc(rel(img.file))}"><img src="${esc(rel(img.file))}" alt="${esc(img.title || img.name)}" loading="lazy"></a><figcaption><code>${esc(img.label)}</code> ${esc(img.title)}</figcaption></figure>`).join('\n')}
</main>
</html>
`, 'utf8');
  return { png, html, count: images.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  helpIfAsked('使い方: node sheet.mjs <題材> [--from qa|export] [--cols 6] [--width 320]\n全枚の画像(既定は qa.ps1 の .tmp/slides/<題材>/qa/、--from export は export.ps1 の画像)を縮小して並べ、.tmp/slides/<題材>/sheet.png と、題を添えた sheet.html を書きます。sharp が要ります。');
  const args = cli(process.argv.slice(2), ['from', 'cols', 'width']);
  try {
    const topic = assertTopic(args.positional[0]);
    const from = args.values.get('from') || 'qa';
    if (!['qa', 'export'].includes(from)) throw new Error('--from は qa か export にします');
    const r = await contactSheet(topic, { from, cols: Number(args.values.get('cols') || 6), width: Number(args.values.get('width') || 320) });
    const out = (f) => path.relative(ROOT, f).split(path.sep).join('/');
    console.log(`wrote ${out(r.png)} と ${out(r.html)} (slides ${r.count})`);
  } catch (e) {
    console.error(`✖ ${e.message}`);
    process.exit(1);
  }
}
