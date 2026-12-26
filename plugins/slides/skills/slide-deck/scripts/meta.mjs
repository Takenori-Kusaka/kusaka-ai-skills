// スライド(付録)のメタ情報 slides/<題材>/meta.json を作る・確かめる。
//
//   node <scripts>/meta.mjs <題材>                         原稿から数え直して書く(手で書いた欄は保つ)
//   node <scripts>/meta.mjs <題材> --check                 書かずに、原稿と食い違う点だけを出す(非 0 で終わる)
//   node <scripts>/meta.mjs <題材> --exported [<pdf>]      書き出した PDF を記録する(日付・枚数・ハッシュ)
//   node <scripts>/meta.mjs <題材> --set docswell.url=https://…  手で書く欄を 1 つ入れる(status / canon.* / license.* / docswell.*)
//
// 出力物(pptx・PDF・PNG)はコミットしません。代わりにこのファイルをコミットし、「どの原稿から、何枚の、どの版の
// 正本に基づくスライドを、どこへ公開したか」を追えるようにします(図の .png.json と同じ考え方。references/setup.md)。
//
//   機械が書く欄: topic / title / slides / parts / source / tokensSha256 / export
//   人が書く欄:   status(draft → ready → published) / canon / license / docswell

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, TOKENS_PATH } from './lib.mjs';
import { cli, helpIfAsked, assertTopic, assemble, sourceHash, sha256, SLIDES_DIR, OUT_DIR } from './deck.mjs';

const abs = (p) => (path.isAbsolute(p) ? p : path.join(ROOT, p));
export const metaPath = (topic) => `${SLIDES_DIR}/${topic}/meta.json`;
export const STATUSES = ['draft', 'ready', 'published'];
const SETTABLE = /^(status|canon\.[a-zA-Z]+|license\.[a-zA-Z]+|docswell\.[a-zA-Z]+)$/;

export function tokensHash() {
  return sha256(fs.readFileSync(abs(TOKENS_PATH), 'utf8').replace(/\r\n/g, '\n'));
}

export function readMeta(topic) {
  const p = abs(metaPath(topic));
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}

/** Fields computed from the manuscript. canon: the meta.json "canon" printed on the slides (default: as on disk). */
export async function computed(topic, canon) {
  const { L, config, map, canonMissing } = await assemble(topic, { icons: false, ...(canon ? { canon } : {}) });
  const src = sourceHash(topic, ...(canon ? [canon] : []));
  return {
    topic,
    title: config.title || '',
    slides: L.slides.length,
    parts: map.map((m) => ({ file: m.file.replace(`${SLIDES_DIR}/${topic}/`, ''), section: m.section, slides: m.slides, ...(m.missing ? { missing: true } : {}) })),
    source: { sha256: src.sha256, files: src.files.map((f) => f.replace(`${SLIDES_DIR}/${topic}/`, '')) },
    tokensSha256: tokensHash(),
    canonMissing,
  };
}

/** Merge computed fields into the existing meta, keeping the hand-written ones. */
export function mergeMeta(existing, calc) {
  const e = existing || {};
  return {
    '//': 'スライド(付録)のメタ情報。出力物(pptx・PDF・PNG)の代わりにコミットする。topic / title / slides / parts / source / tokensSha256 / export は meta.mjs が書く。手で書くのは status・canon・license・docswell だけ(references/setup.md)',
    topic: calc.topic,
    title: calc.title,
    status: STATUSES.includes(e.status) ? e.status : 'draft',
    slides: calc.slides,
    parts: calc.parts,
    source: calc.source,
    tokensSha256: calc.tokensSha256,
    canon: e.canon || { name: '', repository: '', path: '', url: '', commit: '', version: '', confirmedAt: '' },
    license: e.license || { canon: '', attribution: '', changes: '' },
    docswell: Object.assign({ url: null, id: null, publishedAt: null, replacedAt: null }, e.docswell || {}),
    export: Object.assign({ at: null, sourceSha256: null, slides: null, pdfSha256: null }, e.export || {}),
  };
}

/**
 * Whether the source document named by canon.path is a file of this repository that still says it is not public
 * (front matter "published: false", "private: true" or "draft: true"). null when there is no such file or no front matter.
 */
export function canonUnpublished(canon) {
  if (!canon?.path) return null;
  const p = abs(canon.path);
  if (!fs.existsSync(p) || !fs.statSync(p).isFile()) return null;
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(p, 'utf8'));
  if (!m) return null;
  const hit = /^(published:\s*false|private:\s*true|draft:\s*true)\s*$/m.exec(m[1]);
  return hit ? hit[1].replace(/\s+/g, ' ') : null;
}

/**
 * Compare meta.json with the manuscript. Returns [{ severity, message }].
 * While status is "draft" a stale hash is a warning (Parts are still being written); from "ready" on it is an error.
 */
export function compareMeta(meta, calc) {
  const out = [];
  if (!meta) return [{ severity: 'error', message: 'meta.json がありません。meta.mjs <題材> で作ります' }];
  const stale = meta.status === 'draft' || !STATUSES.includes(meta.status) ? 'warning' : 'error';
  if (!STATUSES.includes(meta.status)) out.push({ severity: 'error', message: `status「${meta.status}」は ${STATUSES.join(' / ')} のどれかにします` });
  if (meta.source?.sha256 !== calc.source.sha256) out.push({ severity: stale, message: '原稿のハッシュが meta.json と違います(原稿を変えたら meta.mjs <題材> で書き直します)' });
  else if (meta.slides !== calc.slides) out.push({ severity: 'error', message: `枚数が違います(meta.json ${meta.slides}、原稿 ${calc.slides})。meta.json を手で編集していませんか` });
  if (meta.tokensSha256 && meta.tokensSha256 !== calc.tokensSha256) out.push({ severity: 'warning', message: 'ブランドのトークン(brand/dist/tokens.flat.json)が、メタ情報を書いたときから変わっています。組み立て直して見た目を確かめ、slides:meta を書き直します' });
  for (const k of calc.canonMissing || []) out.push({ severity: meta.status === 'draft' ? 'warning' : 'error', message: `deck.json か Part が {canon.${k}} を表示しますが、meta.json の canon.${k} が空です。meta.mjs <題材> --set canon.${k}=<値> で入れます(スライドには「〔canon.${k} 未記入〕」と出ます)` });
  if (meta.status !== 'draft') {
    for (const k of ['name', 'commit', 'confirmedAt']) if (!meta.canon?.[k]) out.push({ severity: 'error', message: `canon.${k} が空です。正本の場所・版(コミット)・確認日を書きます` });
    if (!meta.license?.attribution) out.push({ severity: 'error', message: 'license.attribution が空です。出典とライセンスの表示を書きます' });
  }
  if (meta.status === 'published' && !meta.docswell?.url) out.push({ severity: 'error', message: 'status が published なのに docswell.url が空です' });
  // A deck is a second entrance to its source document. Published before the source, it points the reader at something they cannot open.
  if (meta.status === 'published') {
    if (!/^https?:\/\/\S+$/.test(meta.canon?.url || '')) out.push({ severity: 'error', message: 'status が published なのに canon.url が空です。元の文書が公開されている場所の URL を書きます(meta.mjs <題材> --set canon.url=<URL>)。元の文書がまだ公開されていないなら、スライドを先に公開しません' });
    const closed = (calc.canonUnpublished !== undefined ? calc.canonUnpublished : canonUnpublished(meta.canon));
    if (closed) out.push({ severity: 'error', message: `status が published ですが、元の文書(${meta.canon.path})は未公開です(${closed})。元の文書を先に公開するか、スライドを非公開に戻して status を ready にします` });
  }
  if (meta.docswell?.url && !/^https:\/\/www\.docswell\.com\/s\//.test(meta.docswell.url)) out.push({ severity: 'error', message: `docswell.url が Docswell のスライドの URL の形ではありません: ${meta.docswell.url}` });
  if (meta.docswell?.url && meta.export?.sourceSha256 && meta.export.sourceSha256 !== calc.source.sha256) out.push({ severity: 'warning', message: '公開中のスライド(Docswell)は、今の原稿より前の原稿から書き出したものです。書き出し直して、同じ URL で差し替えます(依頼者の承認が要ります)' });
  return out;
}

function setPath(obj, dotted, value) {
  const keys = dotted.split('.');
  let o = obj;
  for (const k of keys.slice(0, -1)) o = o[k] ??= {};
  o[keys.at(-1)] = value === 'null' || value === '' ? null : value;
}

export function writeMeta(topic, meta) {
  fs.writeFileSync(abs(metaPath(topic)), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  helpIfAsked('使い方: node meta.mjs <題材>                     原稿から数え直して slides/<題材>/meta.json を書く\n        node meta.mjs <題材> --check             書かずに、原稿との食い違いを出す(エラーがあれば非 0)\n        node meta.mjs <題材> --exported [<pdf>]  書き出した PDF を記録する\n        node meta.mjs <題材> --set <欄>=<値>      status / canon.* / license.* / docswell.* を 1 つ入れる');
  const args = cli(process.argv.slice(2), ['set', 'exported']);
  try {
    const topic = assertTopic(args.positional[0]);
    const existing = readMeta(topic);
    // --set canon.<key> changes what the slides print, so the manuscript is counted with the value about to be written.
    const pending = mergeMeta(existing, { source: {}, parts: [] });
    let setKey = null;
    if (args.values.has('set')) {
      const kv = args.values.get('set');
      const eq = kv.indexOf('=');
      setKey = eq < 0 ? kv : kv.slice(0, eq);
      if (eq < 0 || !SETTABLE.test(setKey)) throw new Error(`--set は status / canon.* / license.* / docswell.* の欄だけを、key=value の形で受け付けます(受け取った値: ${kv})`);
      setPath(pending, setKey, kv.slice(eq + 1));
      if (!STATUSES.includes(pending.status)) throw new Error(`status は ${STATUSES.join(' / ')} のどれかにします`);
    }
    const calc = await computed(topic, pending.canon);
    if (args.flags.has('check')) {
      const problems = compareMeta(existing, calc);
      for (const p of problems) console.log(`  ${p.severity === 'error' ? '✖' : '⚠'} ${metaPath(topic)} ${p.message}`);
      console.log(`meta: errors ${problems.filter((p) => p.severity === 'error').length}, warnings ${problems.filter((p) => p.severity === 'warning').length}`);
      process.exit(problems.some((p) => p.severity === 'error') ? 1 : 0);
    }
    const meta = mergeMeta(setKey ? pending : existing, calc);
    if (args.flags.has('exported') || args.values.has('exported')) {
      const pdf = abs(args.values.get('exported') || `${OUT_DIR}/${topic}/export/${topic}.pdf`);
      if (!fs.existsSync(pdf)) throw new Error(`書き出した PDF がありません: ${path.relative(ROOT, pdf).split(path.sep).join('/')}(export.ps1 で書き出します)`);
      meta.export = { at: new Date().toISOString().slice(0, 10), sourceSha256: calc.source.sha256, slides: calc.slides, pdfSha256: sha256(fs.readFileSync(pdf)) };
    }
    writeMeta(topic, meta);
    console.log(`wrote ${metaPath(topic)} (slides ${meta.slides}, parts ${meta.parts.length}, status ${meta.status}, source ${meta.source.sha256.slice(0, 12)})`);
  } catch (e) {
    console.error(`✖ ${e.message}`);
    process.exit(1);
  }
}
