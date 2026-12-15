#!/usr/bin/env python3
"""直しの前と後で、成果物の量を比べる。標準ライブラリだけで動く。

例:
  python3 compare_size.py before.md after.md
  python3 compare_size.py --git HEAD~1 docs/report.md src/app.py
  python3 compare_size.py --git HEAD~1 --comments src/app.py
"""
import argparse
import subprocess
import sys

COMMENT_MARKS = ('#', '//', '/*', '*', '--', '"""', "'''")


def measure(text, comments):
    lines = [line for line in text.splitlines() if line.strip()]
    if comments:
        lines = comment_lines(lines)
    return len(lines), sum(len(line.strip()) for line in lines)


def comment_lines(lines):
    picked, quote = [], None
    for line in lines:
        stripped = line.strip()
        if quote:
            picked.append(line)
            if quote in stripped:
                quote = None
            continue
        if stripped.startswith(('"""', "'''")):
            picked.append(line)
            if stripped.count(stripped[:3]) == 1:
                quote = stripped[:3]
        elif stripped.startswith(COMMENT_MARKS):
            picked.append(line)
    return picked


def read(path):
    with open(path, encoding='utf-8', errors='replace') as fp:
        return fp.read()


def main():
    parser = argparse.ArgumentParser(
        description='直しの前と後で、空行を除いた行数と字数を比べる。',
        epilog='--fail-on-growth を付けると、行数か字数が増えたファイルが 1 つでもあれば、終了コードは 1。'
               '--comments は、行の先頭がコメントの記号で始まる行と、三連の引用符で囲んだ行だけを数える'
               '(コードの後ろに付けたコメントは数えない)。')
    parser.add_argument('paths', nargs='+', help='--git を付けないとき: 前のファイルと、後のファイルの 2 つ。'
                                               '--git を付けたとき: 比べるファイル(複数可)')
    parser.add_argument('--git', metavar='REV', help='前の版の git のリビジョン。後の版は、作業フォルダのファイル')
    parser.add_argument('--comments', action='store_true', help='コメントと docstring の行だけを数える')
    parser.add_argument('--fail-on-growth', action='store_true', help='行数か字数が増えたら、終了コード 1 で終わる')
    args = parser.parse_args()

    if args.git:
        pairs = []
        for path in args.paths:
            shown = subprocess.run(['git', 'show', '%s:./%s' % (args.git, path)], capture_output=True, text=True)
            if shown.returncode != 0:
                sys.exit('前の版を読めない: %s(%s)' % (path, shown.stderr.strip()))
            pairs.append((path, shown.stdout, read(path)))
    else:
        if len(args.paths) != 2:
            parser.error('--git を付けないときは、前のファイルと、後のファイルの 2 つを渡す')
        pairs = [(args.paths[1], read(args.paths[0]), read(args.paths[1]))]

    grew = False
    print('| ファイル | 行数(前) | 行数(後) | 差 | 字数(前) | 字数(後) | 差 |')
    print('| --- | ---: | ---: | ---: | ---: | ---: | ---: |')
    for path, before, after in pairs:
        (l1, c1), (l2, c2) = measure(before, args.comments), measure(after, args.comments)
        print('| %s | %d | %d | %+d | %d | %d | %+d |' % (path, l1, l2, l2 - l1, c1, c2, c2 - c1))
        grew = grew or l2 > l1 or c2 > c1
    if grew:
        print('\n行数か字数が増えたファイルがある。削る、言い換える、作りを直す、の順で、直し方を検討し直す。')
    sys.exit(1 if grew and args.fail_on_growth else 0)


if __name__ == '__main__':
    main()
