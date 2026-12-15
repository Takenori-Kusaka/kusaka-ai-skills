#!/usr/bin/env python3
"""reading_log.py の 1 つの版を、決まった条件で測り、results.json を書く。標準ライブラリだけで動く。

測ること(規模ごと):
  runs_ms       回ごとの、呼び出し 1 回の所要時間の中央値(ms)。回ごとに、元の DB の写しから始める
  sql_per_call  呼び出し 1 回が出す SQL の本数(実際に出た文を数える)
  plan          主な問い合わせの実行計画
  rows          返った行の数

例:
  python3 measure.py --version 1 --out raw/before
  python3 measure.py --version 2 --out raw/after --sizes 1000,10000 --rounds 3 --calls 30
"""
import argparse
import json
import shutil
import sqlite3
import statistics
import sys
import tempfile
import time
from pathlib import Path

import reading_log


def one_round(base, work, version, calls, warmup):
    shutil.copyfile(base, work)
    conn = sqlite3.connect(work)
    for _ in range(warmup):
        reading_log.recent(conn, version, 1)
    times = []
    for i in range(calls):
        reader = 1 + i % 10
        start = time.perf_counter()
        reading_log.recent(conn, version, reader)
        times.append((time.perf_counter() - start) * 1000)
    conn.close()
    return statistics.median(times)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--version', type=int, choices=(1, 2), required=True)
    parser.add_argument('--out', type=Path, required=True, help='results.json を書くフォルダ')
    parser.add_argument('--sizes', default='1000,10000,100000', help='行の数(カンマ区切り)')
    parser.add_argument('--rounds', type=int, default=3, help='回の数。既定は 3')
    parser.add_argument('--calls', type=int, default=30, help='1 回の中の呼び出しの数。既定は 30')
    parser.add_argument('--warmup', type=int, default=5, help='回の初めに捨てる呼び出しの数。既定は 5')
    args = parser.parse_args()

    cases = []
    with tempfile.TemporaryDirectory() as tmp:
        for size in (int(s) for s in args.sizes.split(',')):
            base, work = Path(tmp) / f'base-{size}.db', Path(tmp) / 'work.db'
            reading_log.create(base, args.version, size)
            runs = [one_round(base, work, args.version, args.calls, args.warmup) for _ in range(args.rounds)]

            shutil.copyfile(base, work)
            conn = sqlite3.connect(work)
            issued = []
            conn.set_trace_callback(issued.append)
            rows = len(reading_log.recent(conn, args.version, 1))
            conn.set_trace_callback(None)
            plan = ' / '.join(r[3] for r in conn.execute('EXPLAIN QUERY PLAN ' + reading_log.MAIN_QUERY[args.version], (1,)))
            conn.close()
            cases.append({'case': '最近の 20 件', 'size': size, 'runs_ms': runs, 'sql_per_call': len(issued),
                          'plan': plan, 'rows': rows})
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / 'results.json').write_text(json.dumps({'cases': cases}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'書いた: {args.out / "results.json"}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
