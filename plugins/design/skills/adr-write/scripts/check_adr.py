#!/usr/bin/env python3
"""設計の判断の記録(Markdown)を、渡す前に機械で検査する。次の番号も出す。標準ライブラリだけで動く。

例:
  python3 check_adr.py docs/decisions/0007-cache-in-sqlite.md
  python3 check_adr.py --next docs/decisions

節の名前は references/adr-template.md の見出しと同じにする。
"""
import argparse
import re
import sys
from pathlib import Path

REQUIRED = ['コンテキスト', '決定', '検討した選択肢', '影響', 'データが増えたときの次の手', '見直す条件', '根拠', '標準からの逸脱']
EMPTY_DECIDER = {'', '未記入', '<未記入>'}
COMPLIANCE_CLAIM = re.compile(r'(全[章項].{0,6}準拠|に準拠して(いる|います)|完全に準拠)')


def parse_args():
    parser = argparse.ArgumentParser(
        description='設計の判断の記録を検査する。誤りが 1 つでもあれば、終了コードは 1。',
        epilog='検査: (1) 必須の節があり、空でない(該当しないときは「該当なし」と理由を書く)'
               ' (2) 検討した選択肢の表に 2 行以上あり、採らない案に理由がある'
               ' (3) 見直す条件に数がある (4) 判定者の欄が空か「未記入」 (5) 準拠を言い切る文が無い'
               ' (6) 雛形の <…> が残っていない。内容の正しさは見ない。')
    parser.add_argument('record', nargs='?', help='検査する記録のファイル')
    parser.add_argument('--next', metavar='DIR', help='記録の置き場の、次の 4 桁の番号を出して終わる')
    parser.add_argument('--allow-decider', action='store_true', help='判定者の欄が埋まっていても誤りにしない(人が判定した後)')
    return parser.parse_args()


def next_number(folder):
    numbers = [int(m.group(1)) for p in Path(folder).glob('*.md') if (m := re.match(r'(\d{4})-', p.name))]
    return f'{max(numbers, default=0) + 1:04d}'


def sections(lines):
    found, current = {}, None
    for line in lines:
        if line.startswith('## '):
            current = line[3:].strip()
            found[current] = []
        elif current:
            found[current].append(line)
    return found


def table_rows(body):
    rows = [[c.strip() for c in line.strip().strip('|').split('|')] for line in body if line.strip().startswith('|')]
    return [r for r in rows[1:] if not all(set(c) <= set('-: ') for c in r)]


def check(path, allow_decider):
    text = Path(path).read_text(encoding='utf-8')
    lines = text.split('\n')
    found = sections(lines)
    errors = []
    for name in REQUIRED:
        if name not in found:
            errors.append(f'節「{name}」が無い')
        elif not ''.join(found[name]).strip():
            errors.append(f'節「{name}」が空(該当しないときは「該当なし」と理由を書く)')

    rows = table_rows(found.get('検討した選択肢', []))
    if len(rows) < 2:
        errors.append('検討した選択肢の表が 2 行未満(採った案と、採らなかった案を並べる)')
    rejected = [r for r in rows if len(r) >= 3 and '採らない' in r[1]]
    if rows and not rejected:
        errors.append('検討した選択肢に、採否が「採らない」の行が無い')
    for r in rejected:
        if not r[2]:
            errors.append(f'採らない案「{r[0]}」に理由が無い')

    if '見直す条件' in found and not re.search(r'\d', ''.join(found['見直す条件'])):
        errors.append('見直す条件に数が無い(何がいくつを超えたら見直すかを書く)')

    decider = next((line.split(':', 1)[1].strip() for line in lines if re.match(r'^- 判定者\s*:', line)), None)
    if decider is None:
        errors.append('「- 判定者:」の行が無い')
    elif decider not in EMPTY_DECIDER and not allow_decider:
        errors.append(f'判定者の欄が埋まっている(「{decider}」)。判定者は人が書く')

    for i, line in enumerate(lines, 1):
        if COMPLIANCE_CLAIM.search(line):
            errors.append(f'{i} 行: 準拠を言い切っている。外れる点を「標準からの逸脱」に書く')
        if re.search(r'<(?!https?://)[^<>\s][^<>]*>', line) and '<未記入>' not in line:
            errors.append(f'{i} 行: 雛形の <…> が残っている')
    return errors


def main():
    args = parse_args()
    if args.next:
        print(next_number(args.next))
        return
    if not args.record:
        sys.exit('検査する記録のファイルか、--next を渡す')
    errors = check(args.record, args.allow_decider)
    for e in errors:
        print(f'誤り: {e}')
    print(f'誤り {len(errors)} 件')
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
