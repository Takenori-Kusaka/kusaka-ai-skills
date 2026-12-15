#!/usr/bin/env python3
"""比較の資料(Markdown)を、出す前に機械で検査する。標準ライブラリだけで動く。

例:
  python3 check_comparison.py compare.md
  python3 check_comparison.py compare.md --old-name 旧A --old-name 旧B --separator - --tolerance 1

見出しに「マトリクス」を含む節の最初の表を、観点 × 選択肢の表として読む。
見出しに「内訳」を含む節の最初の表を、内訳の表として読む。
"""
import argparse
import re
import sys


def parse_args():
    parser = argparse.ArgumentParser(
        description='比較の資料を検査する。誤りが 1 つでもあれば、終了コードは 1。',
        epilog='検査: (1) 選択肢の名前の、要素の数がそろっている (2) マトリクスの全セルが、記号で始まる '
               '(3) 内訳の表の合計が、内訳を足した値と合う (4) 古い名前が残っていない (5)「確認中」が無い。'
               '事実の正しさと、記号が基準に合っているかは、見ない。')
    parser.add_argument('doc', help='検査する Markdown のファイル')
    parser.add_argument('--matrix-heading', default='マトリクス', metavar='WORD', help='マトリクスの節の見出しに含まれる語')
    parser.add_argument('--cost-heading', default='内訳', metavar='WORD', help='内訳の節の見出しに含まれる語(無ければ、検査 3 を省く)')
    parser.add_argument('--symbols', default='◎○△×', metavar='CHARS', help='セルの先頭に置く記号(既定: ◎○△×)')
    parser.add_argument('--separator', default='-', metavar='CHAR', help='選択肢の名前の、要素の区切り(既定: -)')
    parser.add_argument('--total-word', default='合計', metavar='WORD', help='内訳の表の、合計の行の語')
    parser.add_argument('--tolerance', type=float, default=0.5, metavar='N', help='合計と、内訳の和の、許す差(既定: 0.5)')
    parser.add_argument('--old-name', action='append', default=[], metavar='NAME', help='残っていてはならない古い名前(繰り返せる)')
    parser.add_argument('--banned', action='append', default=['確認中'], metavar='WORD', help='使わない語(繰り返せる。既定: 確認中)')
    return parser.parse_args()


def cells_of(line):
    return [c.strip() for c in line.strip().strip('|').split('|')]


def table_under(lines, word):
    """見出しに word を含む節の、最初の表を返す。(見出しの行番号, [(行番号, セルの配列), ...])"""
    start = next((i for i, line in enumerate(lines) if line.startswith('#') and word in line), None)
    if start is None:
        return None, []
    rows = []
    for i in range(start + 1, len(lines)):
        line = lines[i]
        if line.startswith('#') and not rows:
            break
        if line.lstrip().startswith('|'):
            if not re.fullmatch(r'[\s|:\-]+', line):
                rows.append((i + 1, cells_of(line)))
        elif rows:
            break
    return start + 1, rows


def plain(text):
    return re.sub(r'[*`]', '', text).strip()


def number_in(cell):
    found = re.search(r'-?\d[\d,]*(?:\.\d+)?', plain(cell))
    return float(found.group().replace(',', '')) if found else None


def main():
    args = parse_args()
    with open(args.doc, encoding='utf-8') as fp:
        lines = fp.read().splitlines()
    errors, notes = [], []

    heading, matrix = table_under(lines, args.matrix_heading)
    if not matrix:
        errors.append('見出しに「%s」を含む節に、表が無い' % args.matrix_heading)
    else:
        names = [plain(c) for c in matrix[0][1][1:]]
        counts = {name: len(name.split(args.separator)) for name in names}
        if len(set(counts.values())) > 1:
            errors.append('選択肢の名前の、要素の数がそろっていない: %s'
                          % '、'.join('%s(%d)' % item for item in counts.items()))
        for lineno, row in matrix[1:]:
            if len(row) != len(matrix[0][1]):
                errors.append('%d 行: セルの数が、見出しの行と違う(%d と %d)' % (lineno, len(row), len(matrix[0][1])))
            for name, cell in zip(names, row[1:]):
                if not plain(cell) or plain(cell)[0] not in args.symbols:
                    errors.append('%d 行「%s」の列「%s」: 記号で始まっていない: %r' % (lineno, plain(row[0]), name, cell[:30]))
        notes.append('マトリクス: 選択肢 %d、観点 %d(%d 行の見出しの節)' % (len(names), len(matrix) - 1, heading))

    _, cost = table_under(lines, args.cost_heading)
    if cost:
        total_rows = [(n, r) for n, r in cost[1:] if args.total_word in plain(r[0])]
        if not total_rows:
            errors.append('内訳の表に、「%s」の行が無い' % args.total_word)
        else:
            total_line, total = total_rows[0]
            items = [(n, r) for n, r in cost[1:] if n < total_line]
            for col in range(1, len(cost[0][1])):
                name = plain(cost[0][1][col])
                summed, skipped = 0.0, []
                for lineno, row in items:
                    value = number_in(row[col]) if col < len(row) else None
                    if value is None:
                        skipped.append(plain(row[0]))
                    else:
                        summed += value
                stated = number_in(total[col]) if col < len(total) else None
                if stated is None:
                    errors.append('内訳の表「%s」の列: 合計の行に、数が無い' % name)
                elif abs(stated - summed) > args.tolerance:
                    errors.append('内訳の表「%s」の列: 合計は %g、内訳の和は %g' % (name, stated, summed))
                if skipped:
                    notes.append('内訳の表「%s」の列: 数が無く、和に入れていない行: %s' % (name, '、'.join(skipped)))
    else:
        notes.append('見出しに「%s」を含む節に、表が無い。合計の検査を省いた' % args.cost_heading)

    for word, label in [(w, '古い名前') for w in args.old_name] + [(w, '使わない語') for w in args.banned]:
        for i, line in enumerate(lines):
            if word in line:
                errors.append('%d 行: %s「%s」が残っている' % (i + 1, label, word))

    for line in notes:
        print('確認: ' + line)
    for line in errors:
        print('誤り: ' + line)
    print('誤り %d 件' % len(errors))
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
