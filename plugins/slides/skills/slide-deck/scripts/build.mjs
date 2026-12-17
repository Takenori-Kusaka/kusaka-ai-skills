// スライド(付録)の pptx を組み立てる。
//
//   node <scripts>/build.mjs <題材> [--part pNN[,pMM]] [--out <path>] [--check]
//
// slides/<題材>/deck/ の Part を順に読み、.tmp/slides/<題材>/<題材>.pptx を作ります(--part のときは pNN.pptx)。
// 枚数、根拠の行の漏れ、発表者ノートの漏れ、題の長さの超過を数えて表示します。--check を付けると、
// 問題(エラー)が 1 件でもあれば非 0 で終わります。pptx はコミットしません(.gitignore)。
// PDF と画像の書き出し、はみ出しと重なりの検査は PowerPoint が要るので、qa.ps1 / export.ps1 で行います(Windows 限定)。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from './lib.mjs';
import { applyTheme } from './theme.mjs';
import { cli, helpIfAsked, assertTopic, assemble, findProblems, slideMapText, outDir } from './deck.mjs';

const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');

/** A file held by another program (PowerPoint keeps an open pptx locked on Windows): EBUSY / EPERM / EACCES. */
export function busy(e, file) {
  if (!e || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) return null;
  return new Error(`${rel(file)} に書けません(${e.code})。PowerPoint などで開いたままです。閉じてから、もう一度実行します`);
}

/** Fail before building when the output file is locked, so that nothing is half written. */
export function assertWritable(file) {
  if (!fs.existsSync(file)) return;
  let fd;
  try {
    fd = fs.openSync(file, 'r+');
  } catch (e) {
    throw busy(e, file) || e;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export async function build(topic, { only = null, out = null } = {}) {
  const { L, config, map } = await assemble(topic, { only, icons: true });
  const dir = outDir(topic);
  const file = out ? (path.isAbsolute(out) ? out : path.join(ROOT, out)) : path.join(dir, `${only && only.length === 1 ? only[0] : topic}.pptx`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  assertWritable(file);
  try {
    await L.pres.writeFile({ fileName: file });
    await applyTheme(file, L.theme);
  } catch (e) {
    throw busy(e, file) || e;
  }
  if (!only) fs.writeFileSync(path.join(dir, 'slidemap.txt'), slideMapText(map, L.slides), 'utf8');
  return { file, slides: L.slides, map, problems: findProblems(L.slides, config) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  helpIfAsked('使い方: node build.mjs <題材> [--part pNN[,pMM]] [--out <path>] [--check]\nslides/<題材>/deck/ の Part を組み立て、.tmp/slides/<題材>/<題材>.pptx と slidemap.txt を書きます。--check は、題の長さ・根拠の行・発表者ノートの漏れがあれば非 0 で終わります。');
  const args = cli(process.argv.slice(2), ['part', 'out']);
  try {
    const topic = assertTopic(args.positional[0]);
    const only = args.values.has('part') ? args.values.get('part').split(',').filter(Boolean) : null;
    const r = await build(topic, { only, out: args.values.get('out') });
    for (const m of r.map) console.log(`  ${m.part}\t${m.slides ? `S${m.from}-S${m.to}` : '-'}\t${m.missing ? '⚠ 未作成(飛ばした)' : `${m.slides} 枚`}\t${m.section || ''}`);
    for (const p of r.problems) console.log(`  ${p.severity === 'error' ? '✖' : '⚠'} ${p.part} S${p.n}「${p.title}」[${p.code}] ${p.message}`);
    const errors = r.problems.filter((p) => p.severity === 'error');
    const count = (code) => errors.filter((p) => p.code === code).length;
    console.log(`wrote ${path.relative(ROOT, r.file).split(path.sep).join('/')}`);
    console.log(`slides ${r.slides.length}, content ${r.slides.filter((s) => s.kind === 'content').length}, without refs ${count('SL4')}, without notes ${count('SL5')}, long titles ${count('SL3')}, warnings ${r.problems.length - errors.length}`);
    process.exit(args.flags.has('check') && errors.length ? 1 : 0);
  } catch (e) {
    console.error(`✖ ${e.message}`);
    process.exit(1);
  }
}
