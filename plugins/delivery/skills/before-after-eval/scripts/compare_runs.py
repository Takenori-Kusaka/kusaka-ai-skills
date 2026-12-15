#!/usr/bin/env python3
"""変更の前と後の測定の生の結果から、比べる表を Markdown で書く。標準ライブラリだけで動く。

入力のフォルダ(前と後のそれぞれ):
  results.json      {"cases": [{"case": "...", "size": 1000, "runs_ms": [..], "plan": "...", ...}, ...]}
                    数のリストの項目は、中央値と幅(最小〜最大)を出す。それ以外の値は、前と後を並べる。
  environment.json  env_snapshot.py が書いたもの(無くてもよい。無ければ、条件の表に「記録なし」と出る)

表は数字だけを書く。「差」は後 − 前、「比」は後 ÷ 前。良い・悪いの語は書かない。

例:
  python3 compare_runs.py raw/before raw/after > tables.md
  python3 compare_runs.py raw/before raw/after --keys case,size --labels 前,後
"""
import argparse
import json
import statistics
import sys
from pathlib import Path

SKIP_ENV_PREFIX = '時刻'
EXPECTED_DIFF = {'対象'}


def load(folder):
    results = json.loads((folder / 'results.json').read_text(encoding='utf-8'))['cases']
    env_path = folder / 'environment.json'
    env = json.loads(env_path.read_text(encoding='utf-8')) if env_path.is_file() else {}
    return results, env


def num(v):
    return f'{v:.4g}'


def is_series(v):
    return isinstance(v, list) and v and all(isinstance(x, (int, float)) for x in v)


def env_table(labels, env_a, env_b):
    out = [f'| 項目 | {labels[0]} | {labels[1]} | 前後で |', '| --- | --- | --- | --- |']
    differs = []
    for key in dict.fromkeys([*env_a, *env_b]):
        a, b = env_a.get(key, '(記録なし)'), env_b.get(key, '(記録なし)')
        if key.startswith(SKIP_ENV_PREFIX):
            mark = '比べない'
        elif a == b:
            mark = '同じ'
        else:
            mark = '違う(対象)' if key in EXPECTED_DIFF else '違う'
            if key not in EXPECTED_DIFF:
                differs.append(key)
        out.append(f'| {key} | {a} | {b} | {mark} |')
    return out, differs


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('before', type=Path, help='前の版の結果のフォルダ')
    parser.add_argument('after', type=Path, help='後の版の結果のフォルダ')
    parser.add_argument('--keys', default='case,size', help='行を対応させる項目(カンマ区切り)。既定は case,size')
    parser.add_argument('--labels', default='前,後', help='列の名前(カンマ区切り)。既定は 前,後')
    args = parser.parse_args()
    keys, labels = args.keys.split(','), args.labels.split(',')

    rows_a, env_a = load(args.before)
    rows_b, env_b = load(args.after)
    index = lambda rows: {tuple(r.get(k) for k in keys): r for r in rows}  # noqa: E731
    a_by, b_by = index(rows_a), index(rows_b)
    order = list(dict.fromkeys([*a_by, *b_by]))
    fields = list(dict.fromkeys(f for r in [*rows_a, *rows_b] for f in r if f not in keys))
    series = [f for f in fields if any(is_series(r.get(f)) for r in [*rows_a, *rows_b])]
    values = [f for f in fields if f not in series]

    print('## 測った条件\n')
    table, differs = env_table(labels, env_a, env_b)
    print('\n'.join(table))
    print(f'\n対象のほかに、前後で違う条件: {"、".join(differs) if differs else "無い"}\n')

    head = ' | '.join(keys)
    for field in series:
        print(f'## {field}(中央値と、幅 = 最小〜最大)\n')
        print(f'| {head} | {labels[0]} 中央値 | {labels[0]} 幅 | {labels[0]} 回数 | {labels[1]} 中央値 | {labels[1]} 幅 '
              f'| {labels[1]} 回数 | 差 | 比 |')
        print('| ' + ' | '.join(['---'] * len(keys)) + ' |' + ' ---: |' * 8)
        for key in order:
            cells = []
            meds = []
            for side, by in ((labels[0], a_by), (labels[1], b_by)):
                runs = (by.get(key) or {}).get(field)
                if is_series(runs):
                    meds.append(statistics.median(runs))
                    cells += [num(meds[-1]), f'{num(min(runs))}〜{num(max(runs))}', str(len(runs))]
                else:
                    meds.append(None)
                    cells += [f'({side}は無い)', '', '']
            if None not in meds:
                cells += [f'{meds[1] - meds[0]:+.4g}', num(meds[1] / meds[0]) if meds[0] else '']
            else:
                cells += ['', '']
            print('| ' + ' | '.join(str(k) for k in key) + ' | ' + ' | '.join(cells) + ' |')
        print()

    if values:
        print('## そのほかの値\n')
        print(f'| {head} | 項目 | {labels[0]} | {labels[1]} | 前後で |')
        print('| ' + ' | '.join(['---'] * len(keys)) + ' | --- | --- | --- | --- |')
        for key in order:
            for field in values:
                a, b = (a_by.get(key) or {}).get(field), (b_by.get(key) or {}).get(field)
                if a is None and b is None:
                    continue
                show = lambda v, side: f'`{v}`' if v is not None else f'({side}は無い)'  # noqa: E731
                print('| ' + ' | '.join(str(k) for k in key) + f' | {field} | {show(a, labels[0])} | {show(b, labels[1])} '
                      f'| {"同じ" if a == b else "違う"} |')
        print()
    return 0


if __name__ == '__main__':
    sys.exit(main())
