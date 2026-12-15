#!/usr/bin/env python3
"""測った条件を、測るたびに JSON に書き出す。標準ライブラリだけで動く。

書く項目: 時刻(開始)、対象、OS、CPU、メモリ、Python、作業のフォルダの git のコミットと変更の有無、
--cmd で渡したコマンドの出力の 1 行目、--set で渡した値。
compare_runs.py は、「時刻」で始まる項目を比べず、「対象」は違ってよい項目として扱う。

例:
  python3 env_snapshot.py --out raw/before/environment.json --target "前の版(タグ v1)" \\
      --cmd "sqlite3 --version" --set "データ=固定の種 7、3 段" --set "繰り返し=3 回 × 30 呼び出し"
"""
import argparse
import datetime
import json
import os
import platform
import subprocess
import sys
from pathlib import Path


def first_line(cmd):
    try:
        done = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=30)
    except subprocess.TimeoutExpired:
        return '(30 秒で終わらなかった)'
    text = (done.stdout or done.stderr).strip()
    return text.splitlines()[0] if text else f'(出力なし、終了コード {done.returncode})'


def cpu():
    model = platform.processor() or platform.machine()
    info = Path('/proc/cpuinfo')
    if info.is_file():
        for line in info.read_text().splitlines():
            if line.startswith('model name'):
                model = line.split(':', 1)[1].strip()
                break
    return f'{os.cpu_count()} 論理コア、{model}'


def memory():
    info = Path('/proc/meminfo')
    if info.is_file():
        kb = int(info.read_text().split('MemTotal:')[1].split()[0])
        return f'{kb / 1024 / 1024:.1f} GiB'
    return first_line('sysctl -n hw.memsize') + ' バイト'


def git_state():
    commit = first_line('git rev-parse --short HEAD 2>/dev/null')
    if commit.startswith('('):
        return '(git の作業のフォルダでない)'
    dirty = first_line('git status --porcelain | head -1')
    return commit + ('(コミットしていない変更あり)' if not dirty.startswith('(') else '')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--out', type=Path, required=True, help='書き出す JSON')
    parser.add_argument('--target', required=True, help='測る対象の版の名前(コミット、タグ、イメージ)')
    parser.add_argument('--cmd', action='append', default=[], help='出力の 1 行目を記録するコマンド(道具の版など)。何度でも')
    parser.add_argument('--set', action='append', default=[], help='項目=値。測り方(負荷、データ、繰り返し)を書く。何度でも')
    args = parser.parse_args()

    env = {
        '時刻(開始)': datetime.datetime.now().astimezone().isoformat(timespec='seconds'),
        '対象': args.target,
        'OS': f'{platform.system()} {platform.release()}',
        'CPU': cpu(),
        'メモリ': memory(),
        'Python': platform.python_version(),
        '作業のフォルダの git': git_state(),
    }
    for cmd in args.cmd:
        env[cmd] = first_line(cmd)
    for pair in args.set:
        key, _, value = pair.partition('=')
        env[key.strip()] = value.strip()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(env, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'書いた: {args.out}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
