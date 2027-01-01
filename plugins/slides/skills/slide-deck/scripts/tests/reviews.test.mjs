// 点検の記録(SL17)と、元の文書の公開(SL7)の試験。node --test <scripts>/tests/ で動く(Node の標準の機能だけ)。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFindings, checkLedger, hasTitleTable } from '../reviews.mjs';
import { compareMeta } from '../meta.mjs';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);

const READER = [
  '| 番号 | 1 文 | 分からない語 | 聞き返したくなる点 | 納得度 |',
  '| --- | --- | --- | --- | --- |',
  '| 1 | 表紙である | なし | 元の文書は読めるのか | △ |',
  '| 2 | 事故の経過である | なし | なし | ○ |',
  '| 3 | 言えない | 略語 | 何の表か | × |',
  '| 4 | 言えない | なし | なし | ○ |',
].join('\n');

const FACT = [
  '| # | スライド | 何が違うか | 重さ |',
  '| --- | --- | --- | --- |',
  '| 1 | S1 | 日数が違う | 高 |',
  '| 2 | S3 | 条件が落ちている | 低 |',
  '',
  '| # | 記事の箇所 | 何が違うか | 重さ |',
  '| --- | --- | --- | --- |',
  '| A1 | 4.2 節 | 文が崩れている | 中 |',
].join('\n');

const files = { 'reviews/reader-1.md': READER, 'reviews/fc/factcheck-1.md': FACT, 'reviews/reader-2.md': '| 番号 | 1 文 | 語 | 点 | 納得度 |\n| --- | --- | --- | --- | --- |\n| 1 | 表紙である | なし | なし | ○ |', 'reviews/fc/factcheck-2.md': '指摘なし' };
const readFile = (f) => files[f] ?? null;
const fix = (id) => ({ id, decision: 'fix', reason: '' });
const full = () => ({
  rounds: [
    { kind: 'reader', file: 'reviews/reader-1.md', reviewedSha256: A, findings: [fix('S1'), fix('S3'), fix('S4')] },
    { kind: 'factcheck', file: 'reviews/fc/factcheck-1.md', reviewedSha256: A, findings: [fix('1'), { id: '2', decision: 'keep', reason: '面の字数の上限の中に収まらないため' }, fix('A1')] },
    { kind: 'reader', file: 'reviews/reader-2.md', reviewedSha256: B, findings: [] },
    { kind: 'factcheck', file: 'reviews/fc/factcheck-2.md', reviewedSha256: B, findings: [] },
  ],
  fixedInSha256: C,
});
const errors = (r) => r.filter((x) => x.severity === 'error').map((x) => x.message);

test('読者役の出力から、△・×・「言えない」の行だけを指摘として読む', () => {
  assert.deepEqual(parseFindings(READER, 'reader').ids.map((x) => x.id), ['S1', 'S3', 'S4']);
});

test('題だけの表がある出力は、題の △・× と、冒頭の 6 枚の分からない語も、判定によらず読む', () => {
  const md = ['| 番号 | 何の話か | 何を指すか分からない言い方 | 判定 |', '| --- | --- | --- | --- |',
    '| 題1 | 返却の話 | なし | ○ |', '| 題2 | 言えない | 来週 | × |', '| 題3 | 決まりの話 | 11 の決まり | △ |', '',
    READER, '| 5 | 手順である | 行送り | なし | ○ |', '| 7 | 結果である | 略語 | なし | ○ |'].join('\n');
  const { ids, problems } = parseFindings(md, 'reader');
  assert.deepEqual(ids.map((x) => x.id), ['題2', '題3', 'S1', 'S3', 'S4', 'S5']);
  assert.deepEqual(problems, []);
});

test('題の番号は、空白・全角・太字でも読む。「なし。」は語と数えない。題だけの表が無い出力は、前と同じに読む', () => {
  for (const no of ['題 4', '題４', '**題4**']) {
    const md = `| ${no} | 言えない | 来週 | × |\n\n| 1 | 表紙 | なし。 | - | ○ |\n| 2 | 経過 | 特に無し | - | ○ |\n| 3 | 表 | なし（前の枚で説明） | - | ○ |\n| 5 | 手順 | 行送り | - | ○ |`;
    assert.deepEqual(parseFindings(md, 'reader').ids.map((x) => x.id), ['題4', 'S5'], no);
  }
  assert.equal(hasTitleTable(READER), false);
  assert.deepEqual(parseFindings(`${READER}\n| 5 | 手順 | 行送り | - | ○ |`, 'reader').ids.map((x) => x.id), ['S1', 'S3', 'S4']);
});

test('照合の出力から、番号のある行を全部読む。表が 2 つあっても読む', () => {
  assert.deepEqual(parseFindings(FACT, 'factcheck').ids.map((x) => x.id), ['1', '2', 'A1']);
});

test('同じ番号が 2 回あれば、区別できないと知らせる', () => {
  assert.equal(parseFindings(`${FACT}\n| 1 | S9 | 別の指摘 | 中 |`, 'factcheck').problems.length, 1);
});

test('採否がそろい、直した版を別の担当が読み、直し終えた版が今の原稿なら、指摘は無い', () => {
  assert.deepEqual(checkLedger(full(), { status: 'ready', sha: C, readFile }), []);
});

test('記録が無い: draft では何も言わず、ready ではエラー', () => {
  assert.deepEqual(checkLedger(null, { status: 'draft', sha: C, readFile }), []);
  assert.equal(errors(checkLedger(null, { status: 'ready', sha: C, readFile })).length, 1);
});

test('△ の指摘を 1 件、採否を書かずに落とすと止まる', () => {
  const l = full();
  l.rounds[0].findings = l.rounds[0].findings.filter((f) => f.id !== 'S1');
  const e = errors(checkLedger(l, { status: 'ready', sha: C, readFile }));
  assert.equal(e.length, 1);
  assert.match(e[0], /採否を書いていない指摘が 1 件.*S1/);
});

test('直さないと決めた指摘には、理由が要る', () => {
  const l = full();
  l.rounds[1].findings[1].reason = '後で';
  assert.match(errors(checkLedger(l, { status: 'ready', sha: C, readFile }))[0], /直さない理由/);
});

test('decision が未記入の指摘があれば止まる', () => {
  const l = full();
  l.rounds[0].findings[0] = { id: 'S1', decision: null, reason: '' };
  assert.match(errors(checkLedger(l, { status: 'ready', sha: C, readFile }))[0], /decision が未記入/);
});

test('直した後の版を、別の担当が読んでいなければ止まる', () => {
  const l = full();
  l.rounds = l.rounds.slice(0, 2);
  const e = errors(checkLedger(l, { status: 'ready', sha: C, readFile }));
  assert.equal(e.length, 2);
  assert.match(e[0], /直した後の版を、別の担当が読んだ記録がありません/);
});

test('同じ版をもう一度読んでも、直した後の版を読んだことにはならない', () => {
  const l = full();
  l.rounds[2].reviewedSha256 = A;
  assert.match(errors(checkLedger(l, { status: 'ready', sha: C, readFile })).join('\n'), /読者役の点検で直した後の版/);
});

test('1 回目で直すものが無ければ、2 回目は要らない', () => {
  const l = { rounds: [{ kind: 'reader', file: 'reviews/reader-2.md', reviewedSha256: C, findings: [] }, { kind: 'factcheck', file: 'reviews/fc/factcheck-2.md', reviewedSha256: C, findings: [] }], fixedInSha256: C };
  assert.deepEqual(checkLedger(l, { status: 'ready', sha: C, readFile }), []);
});

test('記録の後に原稿を変えると止まる', () => {
  assert.match(errors(checkLedger(full(), { status: 'ready', sha: A, readFile }))[0], /今の原稿より前の版/);
});

test('照合の記録が無ければ止まる。点検の出力のファイルが無くても止まる', () => {
  const l = full();
  l.rounds = l.rounds.filter((r) => r.kind !== 'factcheck');
  assert.match(errors(checkLedger(l, { status: 'ready', sha: C, readFile })).join('\n'), /元の文書との照合.*の記録がありません/);
  assert.match(errors(checkLedger(full(), { status: 'ready', sha: C, readFile: () => null })).join('\n'), /点検の出力のファイルがありません/);
});

test('draft と、記録ができる前に公開した題材では、警告にとどまる', () => {
  for (const o of [{ status: 'draft' }, { status: 'published', legacy: true }]) {
    const r = checkLedger({ rounds: [], fixedInSha256: null }, { ...o, sha: C, readFile });
    assert.ok(r.length > 0);
    assert.deepEqual(errors(r), []);
  }
});

const META = { status: 'published', slides: 3, source: { sha256: 's' }, canon: { name: '記事', commit: 'c', confirmedAt: '2026-12-01', path: 'articles/x.md', url: 'https://example.com/x' }, license: { attribution: '出典' }, docswell: { url: 'https://www.docswell.com/s/someone/ABC123-x' } };
const CALC = { slides: 3, source: { sha256: 's' }, canonUnpublished: null };

test('published は、元の文書の公開先(canon.url)が無ければ止まる', () => {
  assert.deepEqual(compareMeta(META, CALC), []);
  const m = compareMeta({ ...META, canon: { ...META.canon, url: '' } }, CALC);
  assert.equal(m.length, 1);
  assert.match(m[0].message, /canon\.url が空です/);
});

test('published は、元の文書が未公開のままなら止まる。ready では止めない', () => {
  const closed = { ...CALC, canonUnpublished: 'published: false' };
  assert.match(compareMeta(META, closed)[0].message, /元の文書.*は未公開です/);
  assert.deepEqual(compareMeta({ ...META, status: 'ready' }, closed), []);
});

test('全体の指摘(全1、全2 …)は、判定の欄が無くても読む。直したと書くなら、直した所が要る', () => {
  const md = `${READER}\n\n| 番号 | 種類 | 中身 | 困ること |\n| --- | --- | --- | --- |\n| 全1 | 型 | 「主役」の説明が無い(3、4、22) | 読めない |\n| **全 2** | 足りない問い | どこに置くか | 始められない |`;
  assert.deepEqual(parseFindings(md, 'reader').ids.map((x) => x.id), ['S1', 'S3', 'S4', '全1', '全2']);
  const l = full();
  l.rounds[0].findings.push(fix('全1'), { id: '全2', decision: 'fix', reason: '7 枚目に置き場所を 1 文で書いた' });
  const e = errors(checkLedger(l, { status: 'ready', sha: C, readFile: (f) => (f === 'reviews/reader-1.md' ? md : readFile(f)) }));
  assert.equal(e.length, 1);
  assert.match(e[0], /全1.*直した枚の番号/);
  assert.deepEqual(parseFindings(`| 題1 | 返却の話 | なし | ○ |\n${md}`, 'reader').ids.map((x) => x.id), ['S1', 'S3', 'S4', '全1', '全2']);
  assert.deepEqual(parseFindings('| 全1 | 型 | 中身 | 困ること |', 'factcheck').ids, []);
});
