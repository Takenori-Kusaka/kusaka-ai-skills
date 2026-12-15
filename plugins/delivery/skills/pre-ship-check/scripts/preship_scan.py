#!/usr/bin/env python3
"""外に渡す前のフォルダを、機械で調べる。標準ライブラリだけで動く。読むだけで、何も書き換えない。

例:
  python3 preship_scan.py <渡す形にしたフォルダ>
  python3 preship_scan.py . --max-kb 500 --word 社内の呼び名 --allow-email noreply@example.com
"""
import argparse
import os
import re
import subprocess
import sys

HOME_PATH = re.compile(r'(?:/(?:home|Users)/|[A-Za-z]:\\Users\\)[A-Za-z0-9._-]+')
EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+')
LOCAL_NAMES = re.compile(r'(^|/)(\.env[^/]*|[^/]*\.local\.[^/]*|__pycache__|node_modules|\.cache|\.venv|[^/]*\.pem|[^/]*\.key|'
                         r'id_rsa[^/]*|\.DS_Store|[^/]*_cache)(/|$)')
LONG_LINE = 5000
EXAMPLE_HOSTS = ('example.com', 'example.org', 'example.net')


def parse_args():
    parser = argparse.ArgumentParser(
        description='外に渡す前のフォルダを調べる。「要確認」が 1 件でもあれば、終了コードは 1。',
        epilog='要確認: 端末のパス、メールアドレス、指定した語、手元の設定・キャッシュ・鍵の候補、大きなファイル、'
               '追跡していないファイル、履歴の中の端末のパスと語。情報(終了コードに入れない): ブランチ、リモート、作業場所、作者名の数。'
               '求められたものだけか、相手の側の手順で動くかは、見ない。'
               '5000 字を超える行では、メールアドレスを探さない。')
    parser.add_argument('dir', help='調べるフォルダ(渡す形にしたもの)')
    parser.add_argument('--max-kb', type=int, default=1024, metavar='KB', help='これより大きいファイルを挙げる(既定: 1024)')
    parser.add_argument('--word', action='append', default=[], metavar='WORD', help='入っていてはならない語(繰り返せる。大文字と小文字を区別しない)')
    parser.add_argument('--allow-email', action='append', default=[], metavar='ADDR', help='挙げないメールアドレス(繰り返せる)')
    parser.add_argument('--show', type=int, default=10, metavar='N', help='項目ごとに表示する件数(既定: 10)')
    return parser.parse_args()


def git(root, *args):
    done = subprocess.run(['git', '-C', root] + list(args), capture_output=True, text=True)
    return done.stdout.splitlines() if done.returncode == 0 else None


def walk(root, skip_git):
    for folder, dirs, files in os.walk(root):
        if skip_git and '.git' in dirs:
            dirs.remove('.git')
        for name in files:
            yield os.path.relpath(os.path.join(folder, name), root)


def report(title, hits, show):
    print('\n## %s: %d 件' % (title, len(hits)))
    for line in hits[:show]:
        print('- ' + line)
    if len(hits) > show:
        print('- (ほか %d 件)' % (len(hits) - show))


def main():
    args = parse_args()
    root = os.path.abspath(args.dir)
    if not os.path.isdir(root):
        sys.exit('フォルダが無い: %s' % args.dir)
    is_git = git(root, 'rev-parse', '--git-dir') is not None
    shipped = sorted(walk(root, skip_git=False))
    words = [w.lower() for w in args.word]
    allowed = {a.lower() for a in args.allow_email}

    paths, emails, worded, local, large = [], [], [], [], []
    for rel in shipped:
        full = os.path.join(root, rel)
        if LOCAL_NAMES.search(rel.replace(os.sep, '/')):
            local.append(rel)
        try:
            size = os.path.getsize(full)
            with open(full, 'rb') as fp:
                data = fp.read()
        except OSError:
            continue
        if size > args.max_kb * 1024:
            large.append('%s(%d KB)' % (rel, size // 1024))
        if b'\0' in data[:8000]:
            continue
        for number, line in enumerate(data.decode('utf-8', errors='replace').splitlines(), 1):
            where = '%s:%d' % (rel, number)
            found = HOME_PATH.search(line)
            if found:
                paths.append('%s: %s' % (where, found.group()))
            for address in (EMAIL.findall(line) if '@' in line and len(line) <= LONG_LINE else []):
                if address.lower() not in allowed and not address.lower().endswith(EXAMPLE_HOSTS):
                    emails.append('%s: %s' % (where, address))
            lowered = line.lower()
            worded += ['%s: %s' % (where, w) for w in words if w in lowered]

    print('# 渡す前の機械の確認: %s' % root)
    print('\nファイル %d 個(履歴の管理のフォルダの中を含む)。git の作業フォルダ: %s' % (len(shipped), 'はい' if is_git else 'いいえ'))
    report('要確認: 端末のパス', paths, args.show)
    report('要確認: メールアドレス', emails, args.show)
    if words:
        report('要確認: 指定した語', worded, args.show)
    report('要確認: 手元の設定、キャッシュ、鍵の候補(名前で判定)', local, args.show)
    report('要確認: %d KB を超えるファイル' % args.max_kb, large, args.show)
    findings = len(paths) + len(emails) + len(worded) + len(local) + len(large)

    if is_git:
        untracked = git(root, 'status', '--porcelain', '--ignored') or []
        untracked = [line[3:] for line in untracked if line[:2] in ('??', '!!')]
        report('要確認: 追跡していないファイル(フォルダごと渡すと、入る)', untracked, args.show)
        findings += len(untracked)
        past, commit = [], ''
        for line in git(root, 'log', '--all', '-p', '--no-color', '--format=commit %h') or []:
            if line.startswith('commit '):
                commit = line[7:]
            elif line.startswith('+') and not line.startswith('+++') and len(line) <= LONG_LINE:
                found = HOME_PATH.search(line)
                hit = found.group() if found else next((w for w in words if w in line.lower()), None)
                if hit:
                    past.append('%s: %s' % (commit, hit))
        report('要確認: 履歴の中の、端末のパスと指定した語(過去のコミットが足した行)', sorted(set(past)), args.show)
        findings += len(set(past))
        branches = git(root, 'for-each-ref', '--format=%(refname)') or []
        report('情報: ブランチとタグなどの参照', branches, args.show)
        report('情報: リモート', git(root, 'remote', '-v') or [], args.show)
        report('情報: 作業場所', git(root, 'worktree', 'list') or [], args.show)
        report('情報: 退避した変更', git(root, 'stash', 'list') or [], args.show)
        authors = sorted(set(git(root, 'log', '--all', '--format=%an <%ae>') or []))
        report('情報: 履歴の作者名', authors, args.show)
    print('\n要確認の合計: %d 件' % findings)
    sys.exit(1 if findings else 0)


if __name__ == '__main__':
    main()
