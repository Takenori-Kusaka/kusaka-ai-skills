// 部品ごとの、文の大きさと行間の試験。組み立てた .pptx の中を読む。
// pptxgenjs と、slide.text.* のあるトークンの写しが要る。SLIDES_ROOT に置き場を渡す。無ければ飛ばす。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeLib, loadTokens, requireFromRoot } from '../lib.mjs';

let ready = false;
try { requireFromRoot('pptxgenjs'); requireFromRoot('jszip'); ready = typeof loadTokens()['slide.text.lineMultiple'] === 'number'; } catch { /* skipped */ }

const LONG = 'この文は二十字を超えるので、本文の文として扱われるはずです。';
const CONFIG = { title: '試験', signature: 'example / a-signature-line-longer-than-twenty-characters', author: { name: '係', line: '図書 係 ／ Library Desk, a long author line for the test', links: [{ label: '場所', url: 'https://example.com/a/long/path/to/the/page/of/the/test' }] }, refs: [{ key: 'src', label: '元の文書' }] };

/** Each paragraph of a slide: { text, sizes (pt), pitch, after }. */
async function paragraphs(config, draw) {
  const L = makeLib({ ...CONFIG, ...config }, { icons: false });
  draw(L);
  const zip = await requireFromRoot('jszip').loadAsync(await L.pres.write({ outputType: 'nodebuffer' }));
  const xml = await zip.file('ppt/slides/slide1.xml').async('string');
  return [...xml.matchAll(/<a:p>.*?<\/a:p>/gs)].map(([p]) => ({
    text: [...p.matchAll(/<a:t>(.*?)<\/a:t>/gs)].map((m) => m[1]).join(''),
    sizes: [...new Set([...p.matchAll(/<a:rPr[^>]* sz="(\d+)"/g)].map((m) => m[1] / 100))],
    pitch: +(p.match(/<a:lnSpc><a:spcPct val="(\d+)"/) || [])[1] / 100000 || null,
    after: +(p.match(/<a:spcAft><a:spcPts val="(\d+)"/) || [])[1] / 100 || 0,
  }));
}
const find = (list, part) => list.find((p) => p.text.includes(part)) || assert.fail(`見つからない: ${part}`);
const box = { x: 1, y: 2, w: 6, h: 1 };

test('本文と注記だけが 14pt に上がり、面のまわりの小さい字は、指定のまま', { skip: !ready }, async () => {
  const ps = await paragraphs({}, (L) => {
    L.section(`Part 1 肩書き ${LONG}`);
    const s = L.content('題', { lead: `リード ${LONG}`, tag: '第 3 章', refs: { src: `根拠 ${LONG}` } });
    L.T(s, `本文 ${LONG}`, { ...box, fontSize: 12 });
    L.note(s, 'key', `要点 ${LONG}`, box);
    L.code(s, `code ${LONG}`, box);
    L.flow(s, [{ t: '工程', d: `流れ ${LONG}` }, { t: '次', d: '短い' }], { ...box });
    L.box(s, `箱 ${LONG}`, { ...box, fontSize: 12 });
    L.stat(s, { ...box, value: '42', label: `数字 ${LONG}` });
    L.table(s, [['見出し'], [`表 ${LONG}`]], { ...box, colW: [6] });
  });
  const got = (k) => { const p = find(ps, `${k} ${LONG}`); return [p.sizes, p.pitch]; };
  assert.deepEqual(got('本文'), [[14], 1.25]);
  assert.deepEqual(got('要点'), [[14], 1.25]);
  assert.deepEqual(got('肩書き'), [[11], null]);
  assert.deepEqual(got('根拠'), [[10.5], 0.95]);
  assert.deepEqual(got('code'), [[11], null]);
  assert.deepEqual(got('リード'), [[16], 1.25]);
  assert.deepEqual(got('流れ'), [[12], 1.25]);
  assert.deepEqual(got('箱'), [[12], 1.25]);
  assert.deepEqual(got('数字'), [[13], 1.25]);
  assert.deepEqual(got('表'), [[12], 1.25]);
});

test('最終ページの署名・URL・名乗り・ライセンスは、指定のまま', { skip: !ready }, async () => {
  const ps = await paragraphs({}, (L) => L.closing({ title: '結論', license: `条件 ${LONG}` }));
  assert.deepEqual(find(ps, 'a-signature-line').sizes, [10.5]);
  assert.deepEqual(find(ps, 'https://example.com').sizes, [12]);
  assert.deepEqual(find(ps, 'Library Desk').sizes, [24]);
  assert.deepEqual(find(ps, '条件').sizes, [10.5]);
});

test('人の工程の名前と説明の間は、項目の間にしない', { skip: !ready }, async () => {
  const ps = await paragraphs({}, (L) => L.flow(L.content('題'), [{ t: '人が決める', d: LONG, kind: 'human' }, { t: '次' }], box));
  assert.equal(find(ps, '人が決める').after, 4);
});

test('箇条の中の改行は、箇条を増やさない。項目の間があく', { skip: !ready }, async () => {
  const ps = (await paragraphs({}, (L) => L.bullets(L.content('題'), [`一 ${LONG}\n続き`, `二 ${LONG}`], box))).filter((p) => p.text.includes(LONG));
  assert.equal(ps.length, 2);
  assert.ok(ps[0].text.endsWith('続き'));
  assert.equal(ps[0].after, 14);
});

test('3 つとも null なら、前と同じに組む', { skip: !ready }, async () => {
  const ps = await paragraphs({ text: { lineMultiple: null, itemGap: null, sentenceMin: null } }, (L) => L.T(L.content('題'), `本文 ${LONG}`, { ...box, fontSize: 12 }));
  assert.deepEqual([find(ps, '本文').sizes, find(ps, '本文').pitch], [[12], null]);
});
