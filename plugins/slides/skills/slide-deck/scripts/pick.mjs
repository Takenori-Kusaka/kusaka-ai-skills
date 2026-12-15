// 書き出したスライドの画像から、記事・SNS で使う数枚を images/slides/<題材>/ に写す。
//
//   node <scripts>/pick.mjs <題材> <番号>… [--width 1600]
//   例: node <scripts>/pick.mjs <題材> 3 12 40
//
// 入力は .tmp/slides/<題材>/export/png/sNNN.png(export.ps1 が書き出す 2560×1440。コミットしません)。
// 出力は images/slides/<題材>/sNNN.png と、何から作ったかの記録 picked.json(どちらもコミットします)。
// 全スライドの画像はコミットしません。コミットするのは、記事や SNS に実際に貼る数枚だけです(references/setup.md)。
// images/slides/ は図の検査(lint/policies/diagrams.json)の対象の外です。S1〜S6 は SVG から描いた図のための検査で、
// スライドの画像のソースは原稿(slides/<題材>/deck/)だからです。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, requireFromRoot as require } from './lib.mjs';
import { cli, helpIfAsked, assertTopic, assemble, sourceHash, sha256, OUT_DIR } from './deck.mjs';

export const PICK_DIR = 'images/slides';
export const pngName = (n) => `s${String(n).padStart(3, '0')}.png`;

export async function pick(topic, numbers, { width = 1600 } = {}) {
  const sharp = require('sharp');
  const { L } = await assemble(topic, { icons: false });
  const src = sourceHash(topic);
  const inDir = path.join(ROOT, OUT_DIR, topic, 'export', 'png');
  const outDir = path.join(ROOT, PICK_DIR, topic);
  fs.mkdirSync(outDir, { recursive: true });
  const metaFile = path.join(outDir, 'picked.json');
  const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : { images: {} };
  for (const n of numbers) {
    const rec = L.slides[n - 1];
    if (!rec) throw new Error(`スライド ${n} はありません(全 ${L.slides.length} 枚)`);
    const input = path.join(inDir, pngName(n));
    if (!fs.existsSync(input)) throw new Error(`${path.relative(ROOT, input).split(path.sep).join('/')} がありません。export.ps1 で書き出します`);
    const buf = await sharp(input).resize({ width, withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
    fs.writeFileSync(path.join(outDir, pngName(n)), buf);
    const info = await sharp(buf).metadata();
    meta.images[pngName(n)] = { slide: n, part: rec.part, title: rec.title, width: info.width, height: info.height, sha256: sha256(buf), sourceSha256: src.sha256 };
  }
  const out = {
    '//': 'スライドの画像のうち、記事・SNS で使う数枚の記録。手で編集しない。pick.mjs が書く。sourceSha256 は書き出したときの原稿(slides/<題材>/meta.json の source.sha256)',
    topic,
    images: Object.fromEntries(Object.entries(meta.images).sort(([a], [b]) => (a < b ? -1 : 1))),
  };
  fs.writeFileSync(metaFile, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  helpIfAsked('使い方: node pick.mjs <題材> <番号>… [--width 1600]\n書き出した画像(.tmp/slides/<題材>/export/png/sNNN.png)から、指定した番号の枚を images/slides/<題材>/ に写し、picked.json に記録します。');
  const args = cli(process.argv.slice(2), ['width']);
  try {
    const topic = assertTopic(args.positional[0]);
    const numbers = args.positional.slice(1).map(Number);
    if (!numbers.length || numbers.some((n) => !Number.isInteger(n) || n < 1)) throw new Error('写すスライドの番号を 1 つ以上、整数で渡します(例: pick.mjs <題材> 3 12)');
    const out = await pick(topic, numbers, { width: Number(args.values.get('width') || 1600) });
    for (const n of numbers) console.log(`wrote ${PICK_DIR}/${topic}/${pngName(n)}「${out.images[pngName(n)].title}」`);
    console.log(`wrote ${PICK_DIR}/${topic}/picked.json`);
  } catch (e) {
    console.error(`✖ ${e.message}`);
    process.exit(1);
  }
}
