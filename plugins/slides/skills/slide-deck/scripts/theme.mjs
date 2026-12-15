// pptxgenjs はテーマの配色を書けないので、組み立てた pptx の ppt/theme/theme*.xml に配色と書体を書き込む。
// 東アジアの書体(<a:ea>)も入れる。文字に lang="ja-JP" を付けると PowerPoint は東アジアの書体で組み、
// 日本語の禁則(行頭の句読点など)が効く。入れないと既定の書体に落ちる。
// ついでに zip のディレクトリの項目を落とす(PowerPoint の COM が開くときに修復を求めることがあるため)。

import fs from 'node:fs';
import { requireFromRoot as require } from './lib.mjs';

const SLOTS = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];

export function themeXml(xml, theme) {
  const slot = (k) => `<a:${k}><a:srgbClr val="${theme.colors[k]}"/></a:${k}>`;
  const scheme = `<a:clrScheme name="${theme.name}">${SLOTS.map(slot).join('')}</a:clrScheme>`;
  return xml
    .replace(/<a:clrScheme[\s\S]*?<\/a:clrScheme>/, scheme)
    .replace(/(<a:majorFont>\s*<a:latin typeface=")[^"]*/, `$1${theme.headFontFace}`)
    .replace(/(<a:minorFont>\s*<a:latin typeface=")[^"]*/, `$1${theme.bodyFontFace}`)
    .replace(/(<a:majorFont>[\s\S]*?<a:ea typeface=")[^"]*/, `$1${theme.headFontFace}`)
    .replace(/(<a:minorFont>[\s\S]*?<a:ea typeface=")[^"]*/, `$1${theme.bodyFontFace}`)
    .replace(/(<a:font script="Jpan" typeface=")[^"]*/g, `$1${theme.bodyFontFace}`);
}

export async function applyTheme(file, theme) {
  const JSZip = require('jszip');
  const src = await JSZip.loadAsync(fs.readFileSync(file));
  const out = new JSZip();
  for (const [name, entry] of Object.entries(src.files)) {
    if (entry.dir) continue;
    if (/^ppt\/theme\/theme\d+\.xml$/.test(name)) out.file(name, themeXml(await entry.async('string'), theme), { createFolders: false });
    else out.file(name, await entry.async('nodebuffer'), { createFolders: false });
  }
  fs.writeFileSync(file, await out.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}
