// replace.mjs の試験。node --test <scripts>/tests/ で動く(Node の標準の機能だけ)。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyEdits, replaceInFile } from '../replace.mjs';

const tmp = (name, content) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replace-test-'));
  const f = path.join(dir, name);
  fs.writeFileSync(f, content);
  return f;
};

const PART = "export default (L) => {\n  const s = L.content('題の文。', { notes: '発表者ノートの文です。' });\n  L.T(s, '本文の「引用」と \\'引用符\\' と C:\\\\ の文。');\n};\n";

test('JS の文字列に本物の改行を入れる置き換えは、構文の誤りとして止まり、書かない', () => {
  const f = tmp('p01.mjs', PART);
  const r = replaceInFile(f, [{ old: '発表者ノートの文です。', new: '1 行目です。\n2 行目です。' }]);
  assert.equal(r.ok, false);
  assert.match(r.problems[0], /構文の誤り/);
  assert.equal(fs.readFileSync(f, 'utf8'), PART);
});

test('エスケープの \\n(JSON では "\\\\n")なら通る', () => {
  const f = tmp('p01.mjs', PART);
  const r = replaceInFile(f, [{ old: '発表者ノートの文です。', new: '1 行目です。\\n2 行目です。' }]);
  assert.equal(r.ok, true, r.problems.join());
  assert.ok(fs.readFileSync(f, 'utf8').includes("'1 行目です。\\n2 行目です。'"));
});

test('引用符とバックスラッシュを含む文を、そのまま置き換える', () => {
  const f = tmp('p01.mjs', PART);
  const r = replaceInFile(f, [{ old: "本文の「引用」と \\'引用符\\' と C:\\\\ の文。", new: "直した「引用」と \\'引用符\\' と \\\\ の文。" }]);
  assert.equal(r.ok, true, r.problems.join());
  assert.ok(fs.readFileSync(f, 'utf8').includes("'直した「引用」と \\'引用符\\' と \\\\ の文。'"));
});

test('閉じていない引用符を作る置き換えは止まる', () => {
  const f = tmp('p01.mjs', PART);
  const r = replaceInFile(f, [{ old: '題の文。', new: "題の'文。" }]);
  assert.equal(r.ok, false);
});

test('一意でない・見つからない old は、何も書かない', () => {
  const f = tmp('p01.mjs', PART);
  const r = replaceInFile(f, [{ old: '文', new: '語' }, { old: '無い文', new: 'x' }]);
  assert.equal(r.ok, false);
  assert.equal(r.problems.length, 2);
  assert.match(r.problems[0], /回出ます/);
  assert.equal(fs.readFileSync(f, 'utf8'), PART);
});

test('範囲の重なる 2 件は止まる', () => {
  const r = applyEdits('あいうえお', [{ old: 'あいう', new: 'x' }, { old: 'うえ', new: 'y' }]);
  assert.match(r.problems.join(), /重なって/);
});

test('CRLF と BOM を保ち、old と new の改行をファイルに合わせる', () => {
  const crlf = '\uFEFF# 題\r\n\r\n一つ目の文。\r\n二つ目の文。\r\n';
  const f = tmp('AUTHORING.md', crlf);
  const r = replaceInFile(f, [{ old: '一つ目の文。\n二つ目の文。', new: '直した文。\n足した文。' }]);
  assert.equal(r.ok, true, r.problems.join());
  assert.equal(fs.readFileSync(f, 'utf8'), '\uFEFF# 題\r\n\r\n直した文。\r\n足した文。\r\n');
});

test('JSON を壊す置き換え(値の中の本物の改行)は止まる', () => {
  const f = tmp('deck.json', '{ "subtitle": "副題の文" }\n');
  assert.equal(replaceInFile(f, [{ old: '副題の文', new: '1 行目\n2 行目' }]).ok, false);
  assert.equal(replaceInFile(f, [{ old: '"副題の文"', new: '["1 行目", "2 行目"]' }]).ok, true);
});

test('UTF-8 として読めないファイル(cp932 など)は止まる', () => {
  const f = tmp('p01.mjs', Buffer.from([0x82, 0xa0, 0x0a])); // 「あ」の cp932
  const r = replaceInFile(f, [{ old: 'あ', new: 'い' }]);
  assert.equal(r.ok, false);
  assert.match(r.problems[0], /UTF-8/);
});
