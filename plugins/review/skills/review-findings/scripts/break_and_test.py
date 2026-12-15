#!/usr/bin/env python3
"""実装を 1 か所ずつ壊した写しでテストを実行し、テストが守っていない所を表にする。標準ライブラリだけで動く。

例:
  python3 break_and_test.py --root . --mutations breaks.json --test-cmd "python3 -m unittest -q"
  python3 break_and_test.py --root app --mutations breaks.json --test-cmd "npm test" --out breaks.md

breaks.json は、壊し方の配列である。1 つの壊し方は、次の形を持つ。
  {"id": "B1", "file": "src/fee.py", "old": "if days > 14:", "new": "if days >= 14:", "guards": "14 日目は無料"}
  - file は --root からの相対のパス。old は、そのファイルにちょうど 1 回だけ現れる文字列
  - guards は、その行が守っている決定(表に写すだけ。省ける)
作業ツリーは変えない。壊し方ごとに、一時のフォルダへ写してから壊す。
"""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

DEFAULT_IGNORE = ['.git', '__pycache__', '.pytest_cache', 'node_modules', '.mypy_cache', '.ruff_cache']


def parse_args():
    parser = argparse.ArgumentParser(
        description='実装を 1 か所ずつ壊して、テストが落ちるかを確かめる。',
        epilog='結果: 落ちた(テストが守っている)/ 通った(守っていない)/ 適用できない(old が 0 回か 2 回以上)/ 時間切れ。'
               '壊さない写しでテストが落ちるときは、終了コード 2 で止める。通った壊し方があっても、終了コードは 0。')
    parser.add_argument('--root', required=True, help='写す元のフォルダ(テストを実行する場所)')
    parser.add_argument('--mutations', required=True, help='壊し方の JSON のファイル')
    parser.add_argument('--test-cmd', required=True, help='写しの中で実行するテストのコマンド(シェルで実行する)')
    parser.add_argument('--timeout', type=int, default=600, help='1 回のテストの上限の秒数(既定: 600)')
    parser.add_argument('--ignore', action='append', default=[], metavar='NAME', help=f'写さない名前(繰り返せる。既定で {", ".join(DEFAULT_IGNORE)})')
    parser.add_argument('--out', help='表を書き出す Markdown のファイル(省くと、標準出力だけ)')
    return parser.parse_args()


def run_tests(workdir, command, timeout):
    try:
        done = subprocess.run(command, shell=True, cwd=workdir, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return '時間切れ'
    return '通った' if done.returncode == 0 else '落ちた'


def run_on_copy(root, ignore, command, timeout, mutation=None):
    with tempfile.TemporaryDirectory(prefix='break-') as tmp:
        work = Path(tmp) / 'w'
        shutil.copytree(root, work, ignore=shutil.ignore_patterns(*ignore), symlinks=True)
        if mutation:
            target = work / mutation['file']
            if not target.is_file():
                return '適用できない(ファイルが無い)'
            text = target.read_text(encoding='utf-8')
            count = text.count(mutation['old'])
            if count != 1:
                return f'適用できない(old が {count} 回)'
            target.write_text(text.replace(mutation['old'], mutation['new']), encoding='utf-8')
        return run_tests(work, command, timeout)


def cell(text):
    return str(text).replace('|', '\\|').replace('\n', ' ')


def main():
    args = parse_args()
    root = Path(args.root).resolve()
    mutations = json.loads(Path(args.mutations).read_text(encoding='utf-8'))
    for i, m in enumerate(mutations):
        missing = [key for key in ('id', 'file', 'old', 'new') if key not in m]
        if missing:
            sys.exit(f'壊し方 {i + 1} 番目に {", ".join(missing)} が無い')
    ignore = DEFAULT_IGNORE + args.ignore

    baseline = run_on_copy(root, ignore, args.test_cmd, args.timeout)
    if baseline != '通った':
        print(f'壊さない写しで、テストが {baseline}。先にテストを通す。', file=sys.stderr)
        sys.exit(2)

    rows = []
    for m in mutations:
        result = run_on_copy(root, ignore, args.test_cmd, args.timeout, m)
        rows.append((m, result))
        print(f'{m["id"]}: {result}', file=sys.stderr)

    lines = ['| ID | 壊し方 | 守る決定 | 結果 |', '| --- | --- | --- | --- |']
    for m, result in rows:
        how = f'`{cell(m["file"])}`: `{cell(m["old"])}` → `{cell(m["new"])}`'
        lines.append(f'| {cell(m["id"])} | {how} | {cell(m.get("guards", ""))} | {result} |')
    survived = [m['id'] for m, result in rows if result == '通った']
    lines.append('')
    lines.append(f'壊し方 {len(rows)} 通りのうち、テストが落ちたのは {sum(r == "落ちた" for _, r in rows)} 通り。'
                 f'テストが通った(守っていない)のは {", ".join(survived) or "無し"}。')
    table = '\n'.join(lines) + '\n'
    print(table)
    if args.out:
        Path(args.out).write_text(table, encoding='utf-8')


if __name__ == '__main__':
    main()
