// 文の組み(slide.text.*)の試験。node --test <scripts>/tests/ で動く(Node の標準の機能だけ)。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setSentences, textSetting } from '../lib.mjs';

const TOKENS = { 'slide.text.sentenceChars': 20, 'slide.text.lineMultiple': 1.25, 'slide.text.itemGap': 0.95, 'slide.text.sentenceMin': 14 };
const SET = textSetting(TOKENS);
const LONG = 'この文は二十字を超えるので、本文の文として扱われます。';

test('トークンに slide.text.* が無ければ、前と同じに組む', () => {
  assert.equal(textSetting({}), null);
  const o = { fontSize: 11 };
  assert.deepEqual(setSentences(LONG, o, null), [LONG, o]);
});

test('deck.json の text で値を変えられ、null で切れる。知らないキーは止まる', () => {
  assert.equal(textSetting(TOKENS, { lineMultiple: null }).lineMultiple, null);
  assert.equal(textSetting(TOKENS, { sentenceMin: 18 }).sentenceMin, 18);
  assert.throws(() => textSetting(TOKENS, { line: 1.2 }), /使えないキー/);
});

test('文は 14pt 以上、行間の倍数 1.25。書き手の大きい値は残す', () => {
  const [runs, o] = setSentences(LONG, { fontSize: 12 }, SET);
  assert.equal(runs[0].options.fontSize, 14);
  assert.equal(o.lineSpacingMultiple, 1.25);
  assert.equal(setSentences(LONG, { fontSize: 18, lineSpacingMultiple: 1.4 }, SET)[1].lineSpacingMultiple, 1.4);
  assert.equal(setSentences(LONG, { fontSize: 18 }, SET)[0][0].options.fontSize, undefined);
});

test('短いラベル、表の中、「※」の注は、大きさを変えない', () => {
  assert.deepEqual(setSentences('短いラベル', { fontSize: 11 }, SET), ['短いラベル', { fontSize: 11 }]);
  assert.equal(setSentences(LONG, { fontSize: 12 }, SET, { inTable: true })[0][0].options.fontSize, undefined);
  assert.equal(setSentences(`※ ${LONG}`, { fontSize: 10.5 }, SET)[0][0].options.fontSize, undefined);
  assert.equal(setSentences(`注: ${LONG}`, { fontSize: 10.5 }, SET)[0][0].options.fontSize, undefined);
  assert.equal(setSentences(`注意したいのは、${LONG}`, { fontSize: 12 }, SET)[0][0].options.fontSize, 14);
});

test('同じ見た目の項目の間だけをあける。見出しと本文の間、最後の項目の後ろは変えない', () => {
  const items = [{ text: '見出し', options: { bold: true, breakLine: true } }, { text: LONG, options: { breakLine: true } }, { text: LONG, options: {} }];
  const [runs] = setSentences(items, { fontSize: 14 }, SET);
  assert.deepEqual(runs.map((r) => r.options.paraSpaceAfter), [undefined, 14, undefined]);
});

test('文の中の改行は、項目に分けない', () => {
  const [runs] = setSentences(`${LONG}\n${LONG}`, { fontSize: 14 }, SET);
  assert.equal(runs.length, 2);
  assert.equal(runs[1].options.softBreakBefore, true);
  assert.equal(runs[0].options.paraSpaceAfter, undefined);
});

test('短い行が 2 行以上ある枠も、行間をそろえる', () => {
  assert.equal(setSentences('一行目\n二行目', { fontSize: 12 }, SET)[1].lineSpacingMultiple, 1.25);
});

test('渡した値を書き換えない', () => {
  const items = [{ text: LONG, options: { breakLine: true } }, { text: LONG, options: {} }];
  const before = JSON.stringify(items);
  setSentences(items, { fontSize: 12 }, SET);
  assert.equal(JSON.stringify(items), before);
});
