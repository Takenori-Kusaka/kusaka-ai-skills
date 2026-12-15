#!/usr/bin/env python3
"""Claude Code のセッションの記録(JSONL)から、スキルの呼び出しを数える。標準ライブラリだけで動く。読むだけで、何も書き換えない。

例:
  python3 skill_calls.py --projects '*my-repo*' --skills-dir ./.claude/skills
  python3 skill_calls.py --projects '*my-repo*' --role dev='*my-repo-dev*' --skills-dir ./.claude/skills --json-out calls.json
"""
import argparse
import collections
import fnmatch
import glob
import json
import os
import re
import sys

COMMAND = re.compile(r'<command-name>/?([\w:.-]+)</command-name>')
SKILL_FILE = re.compile(r'(?:^|/)skills/([\w.-]+)/SKILL\.md$')
KINDS = ('tool', 'slash', 'read')


def parse_args():
    parser = argparse.ArgumentParser(
        description='セッションの記録から、スキルの呼び出しを数え、置いたスキルと突き合わせる。',
        epilog='数えるもの: tool = Skill の道具の呼び出し、slash = 人が打ったスラッシュコマンド、'
               'read = SKILL.md を Read の道具で開いた回数。'
               '数えられないもの: 指示のファイル(CLAUDE.md など)に本文を書き写して読ませた場合、'
               'Read 以外の道具(cat など)で開いた場合。記録が無いことは、読まれなかったことを示さない。'
               'プラグインの名前空間(plugin:skill)は、後ろの skill の名前でも突き合わせる。')
    parser.add_argument('--projects', action='append', required=True, metavar='GLOB',
                        help='記録の親のフォルダの下の、対象のフォルダ名の glob(繰り返せる)。'
                             'フォルダ名は - で始まるので、- で始まる glob は --projects=<GLOB> の形で渡す')
    parser.add_argument('--root', default=os.path.expanduser('~/.claude/projects'),
                        help='記録の親のフォルダ(既定: ~/.claude/projects)')
    parser.add_argument('--role', action='append', default=[], metavar='NAME=GLOB',
                        help='フォルダ名の glob と、役割の名前の対応(繰り返せる)。無ければ、フォルダの名前を役割にする')
    parser.add_argument('--skills-dir', action='append', default=[], metavar='DIR',
                        help='置いたスキルのフォルダ(SKILL.md を持つフォルダの親。繰り返せる)。'
                             '渡すと、記録の無いスキルを「記録なし」と出す')
    parser.add_argument('--json-out', metavar='FILE', help='結果を JSON で書き出す')
    return parser.parse_args()


def role_of(folder, roles):
    for name, pattern in roles:
        if fnmatch.fnmatch(folder, pattern):
            return name
    return folder


def text_of(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return ' '.join(p.get('text', '') for p in content if isinstance(p, dict) and p.get('type') == 'text')
    return ''


def count(root, patterns, roles):
    calls = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
    folders = sorted({d for p in patterns for d in glob.glob(os.path.join(root, p)) if os.path.isdir(d)})
    files = 0
    for folder in folders:
        role = role_of(os.path.basename(folder), roles)
        for path in glob.glob(os.path.join(folder, '**', '*.jsonl'), recursive=True):
            files += 1
            with open(path, encoding='utf-8', errors='replace') as stream:
                for line in stream:
                    try:
                        record = json.loads(line)
                    except ValueError:
                        continue
                    content = (record.get('message') or {}).get('content')
                    if record.get('type') == 'assistant' and isinstance(content, list):
                        for part in content:
                            if not isinstance(part, dict) or part.get('type') != 'tool_use':
                                continue
                            given = part.get('input') or {}
                            if part.get('name') == 'Skill':
                                calls[given.get('skill', '?')][role]['tool'] += 1
                            elif part.get('name') == 'Read':
                                found = SKILL_FILE.search(str(given.get('file_path', '')))
                                if found:
                                    calls[found.group(1)][role]['read'] += 1
                    elif record.get('type') == 'user':
                        for name in COMMAND.findall(text_of(content)):
                            calls[name][role]['slash'] += 1
    return folders, files, calls


def placed_skills(dirs):
    names = set()
    for d in dirs:
        if not os.path.isdir(d):
            sys.exit(f'スキルのフォルダが無い: {d}')
        names |= {e for e in os.listdir(d) if os.path.isfile(os.path.join(d, e, 'SKILL.md'))}
    return sorted(names)


def merged(calls, name):
    total = collections.defaultdict(collections.Counter)
    for key, by_role in calls.items():
        if key == name or key.split(':')[-1] == name:
            for role, counter in by_role.items():
                total[role].update(counter)
    return total


def describe(by_role):
    if not by_role:
        return '記録なし'
    return '、'.join(f'{role} ' + ' '.join(f'{k}={c[k]}' for k in KINDS if c[k]) for role, c in sorted(by_role.items()))


def main():
    args = parse_args()
    roles = []
    for item in args.role:
        if '=' not in item:
            sys.exit(f'--role は NAME=GLOB の形で渡す: {item}')
        roles.append(tuple(item.split('=', 1)))
    folders, files, calls = count(args.root, args.projects, roles)
    if not folders:
        sys.exit(f'対象のフォルダが無い: {args.root} の下の {args.projects}')
    print(f'読んだ記録: フォルダ {len(folders)}、JSONL {files}')
    result = {'folders': [os.path.basename(f) for f in folders], 'files': files}
    if args.skills_dir:
        placed = placed_skills(args.skills_dir)
        rows = {name: merged(calls, name) for name in placed}
        width = max([len(n) for n in placed] + [8])
        print(f'\n置いたスキル {len(placed)}、記録のあるもの {sum(1 for r in rows.values() if r)}')
        for name in placed:
            print(f'  {name:{width}s}  {describe(rows[name])}')
        result['placed'] = {n: {r: dict(c) for r, c in rows[n].items()} for n in placed}
        others = sorted(k for k in calls if k not in placed and k.split(':')[-1] not in placed)
    else:
        others = sorted(calls)
    print('\n置いたスキルの外で、記録のあった名前(組み込みのコマンドを含む):' if args.skills_dir else '\n記録のあった名前:')
    for name in others:
        print(f'  {name}  {describe(calls[name])}')
    result['others'] = {n: {r: dict(c) for r, c in calls[n].items()} for n in others}
    if args.json_out:
        with open(args.json_out, 'w', encoding='utf-8') as out:
            json.dump(result, out, ensure_ascii=False, indent=2)


if __name__ == '__main__':
    main()
