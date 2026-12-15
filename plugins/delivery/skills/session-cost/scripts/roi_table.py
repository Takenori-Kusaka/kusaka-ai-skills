#!/usr/bin/env python3
"""費用と、得たものの 3 つの見方から、ROI の表を作る。標準ライブラリだけで動く。

例:
  python3 roi_table.py roi-input.json

入力の形は assets/roi-input.example.json にある。
"""
import argparse
import json
import math
import sys

LEVELS = ('low', 'mid', 'high')
VIEWS = (('cash', '見方 1: 現金の収入'),
         ('asset_per_reuse', '見方 2: 手元に残った資産と学び'),
         ('outsourcing_minimum', '見方 3: 発注した場合に払う額(求められた最小限)'))


def roi(gain, cost):
    return (gain - cost) / cost * 100


def three(values, fmt):
    return ' / '.join(fmt % values[level] for level in LEVELS)


def main():
    parser = argparse.ArgumentParser(
        description='費用と、得たものの 3 つの見方(現金の収入、手元に残った資産と学び、発注した場合に払う額)から、'
                    '見方ごとの ROI =(得たもの − 費用)÷ 費用 を、低位・中位・高位で出す。',
        epilog='3 つの見方のどれかが無い入力、仮定の一覧(assumptions)が空の入力は、誤りとして止める。'
               '資産の見方は、再利用 1 回で避けられる費用に、回数を掛けて出す。')
    parser.add_argument('input', help='入力の JSON(assets/roi-input.example.json の形)')
    args = parser.parse_args()
    with open(args.input, encoding='utf-8') as fp:
        data = json.load(fp)

    missing = [key for key, _ in VIEWS if key not in data] + [k for k in ('cost', 'assumptions') if not data.get(k)]
    if missing:
        sys.exit('入力に無い(か、空の)キー: %s' % '、'.join(missing))
    for key, _ in VIEWS:
        if set(data[key]) != set(LEVELS):
            sys.exit('%s は、low、mid、high の 3 つの値で書く' % key)
    unit = data.get('currency', '')
    cost = sum(data['cost'].values())
    if cost <= 0:
        sys.exit('費用の合計が 0 以下')

    out = ['# ROI(見方ごと)', '', 'ROI =(得たもの − 費用)÷ 費用。値は、低位 / 中位 / 高位。', '', '## 費用', '',
           '| 項目 | 額(%s) |' % unit, '| --- | ---: |']
    out += ['| %s | %g |' % item for item in data['cost'].items()]
    out += ['| **合計** | **%g** |' % cost, '']
    for key, title in VIEWS:
        gain = data[key]
        out += ['## ' + title, '']
        if key != 'asset_per_reuse':
            out += ['| 得たもの(%s) | ROI |' % unit, '| --- | --- |',
                    '| %s | %s |' % (three(gain, '%g'), three({l: roi(gain[l], cost) for l in LEVELS}, '%+.0f%%')), '']
            continue
        out += ['再利用 1 回で避けられる費用(%s): %s。得たものは、この値に回数を掛けた額。' % (unit, three(gain, '%g')), '',
                '| 再利用の回数 | 得たもの(%s) | ROI |' % unit, '| ---: | --- | --- |']
        for count in data.get('reuse_counts', [0, 1, 3, 5]):
            total = {l: gain[l] * count for l in LEVELS}
            out.append('| %d | %s | %s |' % (count, three(total, '%g'),
                                            three({l: roi(total[l], cost) for l in LEVELS}, '%+.0f%%')))
        even = {l: ('%d 回' % math.ceil(cost / gain[l]) if gain[l] > 0 else '回収しない') for l in LEVELS}
        out += ['', '費用を回収する回数: %s' % three(even, '%s'), '']
    out += ['## 仮定', ''] + ['- ' + line for line in data['assumptions']]
    print('\n'.join(out))


if __name__ == '__main__':
    main()
