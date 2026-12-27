#!/usr/bin/env python3
"""書く前に決めたこと(主張の案のファイル)の形を確かめる。標準ライブラリだけで動く。

例:
  python3 check_brief.py brief.yaml
  python3 check_brief.py --allow-unapproved brief.yaml   # 承認の前に、形だけを確かめる

確かめること:
  - type が、実測、手順、解説、リファレンス、チュートリアルのどれか
  - learning(学び)と evidence(自分で得た結果)がある(リファレンスを除く)
  - --body を付けたとき、evidence の値が本文に出ている
  - reader、after_reading、claim、supports がある
  - claim が 1 文で、80 字まで
  - supports が 1〜3 つ
  - after_reading が「理解する」「知る」で終わっていない
  - approved_at が YYYY-MM-DD(--allow-unapproved を付けないとき)

案のファイルは、references/brief-template.md の形(キー: 値、supports は「- 」の箇条書き)で書く。
"""
import argparse
import re
import sys

CLAIM_MAX = 80
SUPPORTS_MAX = 3
REQUIRED = ('reader', 'after_reading', 'claim')
NO_LEARNING_NEEDED = ('リファレンス',)
TYPES = ('実測', '手順', '解説', 'リファレンス', 'チュートリアル')
PASSIVE_ENDINGS = ('理解する', '理解できる', '知る', '知ることができる', '分かる', 'わかる')


def unquote(value):
    value = value.split(' #')[0].strip() if not value.strip().startswith(('"', "'")) else value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in '"\'':
        return value[1:-1]
    match = re.match(r'^(["\'])(.*)\1\s*(#.*)?$', value)
    return match.group(2) if match else value


LISTS = ('supports', 'evidence', 'must_keep')


def parse(text):
    """Read the flat key: value form of the template. Returns (fields, supports); evidence and must_keep are lists in fields."""
    fields, lists, current = {}, {name: [] for name in LISTS}, None
    for raw in text.splitlines():
        line = raw.rstrip()
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        item = re.match(r'^\s+-\s+(.*)$', line)
        if current and item:
            lists[current].append(unquote(item.group(1)))
            continue
        pair = re.match(r'^([A-Za-z_]+):\s*(.*)$', line)
        if not pair:
            continue
        key, value = pair.group(1), pair.group(2)
        current = key if key in LISTS else None
        if current is None:
            fields[key] = unquote(value)
    fields['evidence'], fields['must_keep'] = lists['evidence'], lists['must_keep']
    return fields, lists['supports']


def missing_evidence(fields, body):
    """Evidence whose value (the text itself, or its first figure) does not appear in the body."""
    flat = re.sub(r'[\s,]', '', body)
    out = []
    for item in fields.get('evidence') or []:
        figure = re.search(r'\d[\d,]*(?:\.\d+)?\s*[^\s\d、。()（）]{0,4}', item)
        needles = [re.sub(r'[\s,]', '', item)] + ([re.sub(r'[\s,]', '', figure.group(0))] if figure else [])
        if not any(n and n in flat for n in needles):
            out.append(item)
    return out


def check(fields, supports, allow_unapproved=False):
    problems = []
    for key in REQUIRED:
        if not fields.get(key, '').strip():
            problems.append(f'{key} が空です')
    if fields.get('type', '').strip() not in TYPES:
        problems.append('type(文書の型)が、' + '、'.join(TYPES) + ' のどれでもありません。型が 2 つ要るなら、記事を分けます')
    if fields.get('type', '').strip() not in NO_LEARNING_NEEDED:
        if not fields.get('learning', '').strip():
            problems.append('learning(学び)が空です。測った、試した結果と、だからどうするかを書きます。書けないなら、公開情報のまとめです。測ってから書くか、書かない案を出します')
        if not fields.get('evidence'):
            problems.append('evidence(自分で得た結果)が空です。他の人の実測の引用は、証拠に数えません')
    claim = fields.get('claim', '').strip()
    if claim:
        if len(claim) > CLAIM_MAX:
            problems.append(f'claim が {len(claim)} 字です({CLAIM_MAX} 字まで)。1 文にできない主張は、まだ決まっていません')
        if claim.count('。') > 1 or '\n' in claim:
            problems.append('claim が 2 文以上です。主張が 2 つあるなら、記事を分けます')
    if not supports:
        problems.append('supports が空です')
    elif len(supports) > SUPPORTS_MAX:
        problems.append(f'supports が {len(supports)} つです({SUPPORTS_MAX} つまで)。支える点が多い記事は、主張が 2 つ以上あります')
    after = fields.get('after_reading', '').strip().rstrip('。')
    if after and after.endswith(PASSIVE_ENDINGS):
        problems.append('after_reading が「理解する」「知る」で終わっています。読み手の行動(〜を決められる、〜を設定できる)で書きます')
    if not allow_unapproved and not re.match(r'^\d{4}-\d{2}-\d{2}$', fields.get('approved_at', '').strip()):
        problems.append('approved_at(依頼者が主張を承認した日。YYYY-MM-DD)がありません。承認の前に、本文を書きません')
    return problems


def main():
    parser = argparse.ArgumentParser(description='主張の案のファイルの形を確かめる')
    parser.add_argument('file')
    parser.add_argument('--allow-unapproved', action='store_true', help='承認の日が無くても通す(承認の前に、形だけを確かめる)')
    parser.add_argument('--body', help='本文のファイル。evidence の値が、本文に出ているかを確かめる')
    args = parser.parse_args()
    with open(args.file, encoding='utf-8') as handle:
        fields, supports = parse(handle.read())
    problems = check(fields, supports, args.allow_unapproved)
    if args.body:
        with open(args.body, encoding='utf-8') as handle:
            for item in missing_evidence(fields, handle.read()):
                problems.append(f'evidence が本文にありません: {item}。外すなら、先に依頼者に見せます')
    for problem in problems:
        print(f'  x {problem}')
    print(f'brief: problems {len(problems)}')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
