// 組み立てから原稿の検査までを、決まった順に 1 回で流す。
//
//   node <scripts>/run.mjs <題材> [--qa] [--strict]
//
//   1. build  pptx と slidemap.txt を書く(build.mjs)
//   2. meta   原稿から数え直して meta.json を書く(手で書く欄は保つ。meta.mjs <題材> と同じ)
//   3. qa     --qa のときだけ。qa.ps1 で全枚の画像と overflow.txt を書き、sheet.mjs で全枚の縮小一覧を作る(PowerPoint の入った Windows)
//   4. check  原稿を検査する(check.mjs <題材> と同じ)
//
// 原稿を直すたびに 4 つを手で並べると、meta を書き直し忘れて SL7 が鳴る。順を道具が持つ。
// 途中の段が止まれば、そこで非 0 で終わる。check はエラーがあれば非 0、--strict は警告でも非 0。

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, SCRIPTS_DIR } from './lib.mjs';
import { cli, helpIfAsked, assertTopic } from './deck.mjs';
import { build } from './build.mjs';
import { computed, mergeMeta, readMeta, writeMeta, metaPath } from './meta.mjs';
import { checkTopic } from './check.mjs';
import { Report } from './support.mjs';
import { contactSheet } from './sheet.mjs';

const posix = (p) => p.split(path.sep).join('/');

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  helpIfAsked('使い方: node run.mjs <題材> [--qa] [--strict]\n組み立て(build)→ meta.json の書き直し(meta)→ 版面の検査(qa。--qa のときだけ、PowerPoint の入った Windows)→ 原稿の検査(check)を、この順に 1 回で流します。途中で止まれば非 0。check のエラーがあれば非 0、--strict は警告でも非 0。');
  const args = cli(process.argv.slice(2));
  let topic;
  try {
    topic = assertTopic(args.positional[0]);
    console.log('1/4 build');
    const b = await build(topic);
    for (const m of b.map) console.log(`  ${m.part}\t${m.slides ? `S${m.from}-S${m.to}` : '-'}\t${m.missing ? '⚠ 未作成(飛ばした)' : `${m.slides} 枚`}\t${m.section || ''}`);
    for (const p of b.problems) console.log(`  ${p.severity === 'error' ? '✖' : '⚠'} ${p.part} S${p.n}「${p.title}」[${p.code}] ${p.message}`);
    const count = (code) => b.problems.filter((p) => p.severity === 'error' && p.code === code).length;
    console.log(`  wrote ${posix(path.relative(ROOT, b.file))}`);
    console.log(`  slides ${b.slides.length}, content ${b.slides.filter((s) => s.kind === 'content').length}, without refs ${count('SL4')}, without notes ${count('SL5')}, long titles ${count('SL3')}`);
    console.log('2/4 meta');
    const meta = mergeMeta(readMeta(topic), await computed(topic));
    writeMeta(topic, meta);
    console.log(`  wrote ${metaPath(topic)} (slides ${meta.slides}, status ${meta.status}, source ${meta.source.sha256.slice(0, 12)})`);
  } catch (e) {
    console.error(`✖ ${e.message}`);
    process.exit(1);
  }
  if (args.flags.has('qa')) {
    console.log('3/4 qa');
    if (process.platform !== 'win32') {
      console.error('✖ qa.ps1 は PowerPoint の入った Windows でだけ動きます。--qa を外して実行します');
      process.exit(1);
    }
    const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS_DIR, 'qa.ps1'), '-Topic', topic, '-Root', ROOT], { stdio: 'inherit' });
    if (r.status !== 0) { console.error('✖ qa.ps1 が止まりました'); process.exit(1); }
    try {
      const sh = await contactSheet(topic);
      console.log(`  wrote ${posix(path.relative(ROOT, sh.png))} と sheet.html(全枚の縮小一覧)`);
    } catch (e) {
      console.error(`  ⚠ 縮小一覧を作れませんでした: ${e.message}`);
    }
  } else {
    console.log('3/4 qa: 飛ばした(--qa で qa.ps1 を流す。PowerPoint の入った Windows)');
  }
  console.log('4/4 check');
  const report = new Report('slides');
  await checkTopic(topic, report);
  report.print();
  process.exit(report.exitCode({ strict: args.flags.has('strict') }));
}
