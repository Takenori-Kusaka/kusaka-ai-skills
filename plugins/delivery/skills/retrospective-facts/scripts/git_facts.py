#!/usr/bin/env python3
"""git の履歴から、振り返りの材料になる事実を集める。標準ライブラリだけで動く。読むだけで、何も書き換えない。

例:
  python3 git_facts.py --repo . --range main..develop --rules docs/rules.md --rules AGENTS.md --word 差し戻し --word やり直し
"""
import argparse
import collections
import subprocess
import sys


def parse_args():
    parser = argparse.ArgumentParser(
        description='git の履歴から、日ごとのコミットの数、直しが重なったファイル、語を含むコミット、'
                    '決まりの文書が足された時期を、Markdown の表で出す。',
        epilog='出すのは、数、日時、題だけである。評価と因果は、書かない。fetch も、書き込みも、しない。')
    parser.add_argument('--repo', default='.', help='リポジトリのフォルダ(既定: .)')
    parser.add_argument('--range', default='HEAD', metavar='REVS', help='対象のコミットの範囲(例: main..develop。既定: HEAD)')
    parser.add_argument('--since', metavar='DATE', help='この日以後のコミットに絞る(例: 2026-01-01)')
    parser.add_argument('--until', metavar='DATE', help='この日以前のコミットに絞る')
    parser.add_argument('--rules', action='append', default=[], metavar='PATH', help='決まりの文書のパス(繰り返せる)')
    parser.add_argument('--word', action='append', default=[], metavar='WORD',
                        help='コミットの題と本文で探す語(繰り返せる。例: 差し戻し、やり直し、revert)')
    parser.add_argument('--top', type=int, default=15, metavar='N', help='直しが重なったファイルを、上から何件出すか(既定: 15)')
    return parser.parse_args()


def main():
    args = parse_args()

    def git(*cmd):
        done = subprocess.run(['git', '-C', args.repo] + list(cmd), capture_output=True, text=True)
        if done.returncode != 0:
            sys.exit('git が失敗した: git %s\n%s' % (' '.join(cmd), done.stderr.strip()))
        return done.stdout.splitlines()

    scope = [args.range] + (['--since', args.since] if args.since else []) + (['--until', args.until] if args.until else [])
    commits = [line.split('\t') for line in git('log', '--no-merges', '--date=iso-strict', '--format=%h\t%ad\t%an\t%s', *scope)]
    print('# git の履歴からの事実\n')
    print('出典: `git log --no-merges %s`。コミット %d 件(マージのコミットを除く)。\n' % (' '.join(scope), len(commits)))
    if not commits:
        return

    print('## 日ごとのコミットの数\n\n| 日 | コミット |\n| --- | ---: |')
    for day, count in sorted(collections.Counter(c[1][:10] for c in commits).items()):
        print('| %s | %d |' % (day, count))

    print('\n## 作者名ごとのコミットの数\n\n| 作者名 | コミット |\n| --- | ---: |')
    for name, count in collections.Counter(c[2] for c in commits).most_common():
        print('| %s | %d |' % (name, count))

    touched = collections.Counter()
    spans = {}
    day = ''
    for line in git('log', '--no-merges', '--date=short', '--format=@%ad', '--name-only', *scope):
        if line.startswith('@'):
            day = line[1:]
        elif line:
            touched[line] += 1
            first, last = spans.get(line, (day, day))
            spans[line] = (min(first, day), max(last, day))
    print('\n## 変更された回数の多いファイル(上から %d 件)\n' % args.top)
    print('| ファイル | 変更したコミットの数 | 最初の日 | 最後の日 |\n| --- | ---: | --- | --- |')
    for path, count in touched.most_common(args.top):
        print('| %s | %d | %s | %s |' % (path, count, spans[path][0], spans[path][1]))

    if args.word:
        print('\n## 語を含むコミット\n\n| 語 | コミット | 日時 | 題 |\n| --- | --- | --- | --- |')
        for word in args.word:
            for line in git('log', '--no-merges', '-i', '--fixed-strings', '--grep', word, '--date=iso-strict',
                            '--format=%h\t%ad\t%s', *scope):
                short, when, subject = line.split('\t', 2)
                print('| %s | %s | %s | %s |' % (word, short, when, subject.replace('|', '/')))

    if args.rules:
        print('\n## 決まりの文書が足された時期\n\n| 文書 | 最初に入った日時 | 変更したコミットの数 | 最後に変更された日時 |\n| --- | --- | ---: | --- |')
        for path in args.rules:
            history = git('log', '--follow', '--date=iso-strict', '--format=%ad', args.range, '--', path)
            if history:
                print('| %s | %s | %d | %s |' % (path, history[-1], len(history), history[0]))
            else:
                print('| %s | 履歴に無い | 0 | — |' % path)


if __name__ == '__main__':
    main()
