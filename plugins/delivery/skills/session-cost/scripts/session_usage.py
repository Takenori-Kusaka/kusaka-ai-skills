#!/usr/bin/env python3
"""Claude Code のセッションの記録から、役割ごとのトークンと、人の作業時間を集計する。

標準ライブラリだけで動く。記録(*.jsonl)は読むだけで、書き換えない。
出力は、Markdown の表(標準出力か --md-out)と、JSON(--json-out を付けたとき)。

例:
  python3 session_usage.py --projects '*myapp*' \\
      --role 開発='*myapp-dev' --role テスト='*myapp-tester' --role 調整役='*myapp' \\
      --rates rates.json --fx 150 --human-hourly-rate 10000 --json-out usage.json
"""
import argparse
import collections
import datetime
import fnmatch
import glob
import json
import os
import sys

TOKEN_KEYS = ('input', 'output', 'cache_read', 'cache_write_5m', 'cache_write_1h')

MACHINE_WRITTEN_PREFIXES = ('<task-notification', '[SYSTEM NOTIFICATION', 'This session is being continued',
                      '<command-', '<local-command', 'Caveat:')
OTHER_SESSION_MARKS = (('cross-session-message', 400), ('Cross-session idle notice', 200),
                       ('Another Claude session sent', 200))


def parse_args():
    p = argparse.ArgumentParser(
        description='Claude Code のセッションの記録から、役割 × モデルのトークンと金額、日ごとの人の作業時間を集計する。',
        epilog='金額は、単価の表を掛けた見積もり。実際の支払いとは一致しない。'
               '人の作業時間は、発言の時刻からの推定で、発言の無い間に読んでいた時間は入らない。')
    p.add_argument('--root', default=os.path.expanduser('~/.claude/projects'),
                   help='記録の親のフォルダ(既定: ~/.claude/projects)')
    p.add_argument('--projects', action='append', required=True, metavar='GLOB',
                   help='対象のフォルダ名の glob(--root の直下。繰り返せる)。例: \'*myapp*\'')
    p.add_argument('--role', action='append', default=[], metavar='NAME=GLOB',
                   help='役割の名前と、フォルダ名の glob(繰り返せる。先に書いたものが優先)')
    p.add_argument('--roles', metavar='FILE',
                   help='役割の対応の JSON({"フォルダ名の glob": "役割の名前", ...}。上から順に当てる。--role の後に当てる)')
    p.add_argument('--rates', metavar='FILE',
                   help='単価の表の JSON(assets/rates.example.json の形)。無ければ、金額を出さない')
    p.add_argument('--fx', type=float, metavar='N',
                   help='為替(単価の通貨 1 に対する、手元の通貨の額)。無ければ、換算しない')
    p.add_argument('--currency', default='円', help='手元の通貨の名前(既定: 円)')
    p.add_argument('--gap-minutes', type=float, default=60, metavar='MIN',
                   help='人の発言の間隔が、この分数以内なら、作業が続いていたと数える(既定: 60)')
    p.add_argument('--human-hourly-rate', type=float, metavar='N',
                   help='人の時給(手元の通貨)。無ければ、人の時間を金額にしない')
    p.add_argument('--utc-offset', type=float, metavar='HOURS',
                   help='日の区切りに使う時差(例: 9)。無ければ、端末の時差')
    p.add_argument('--md-out', metavar='FILE', help='Markdown の出力先(無ければ、標準出力)')
    p.add_argument('--json-out', metavar='FILE', help='JSON の出力先(無ければ、出さない)')
    return p.parse_args()


def load_role_rules(args):
    rules = []
    for item in args.role:
        name, sep, pattern = item.partition('=')
        if not sep or not name or not pattern:
            sys.exit('--role は NAME=GLOB の形で書く: %r' % item)
        rules.append((pattern, name))
    if args.roles:
        with open(args.roles, encoding='utf-8') as fp:
            rules.extend(json.load(fp).items())
    return rules


def role_of(folder, rules):
    for pattern, name in rules:
        if fnmatch.fnmatch(folder, pattern):
            return name
    return folder


def load_rates(path):
    if not path:
        return None
    with open(path, encoding='utf-8') as fp:
        rates = json.load(fp)
    for pattern, row in rates['models'].items():
        missing = [k for k in TOKEN_KEYS if k not in row]
        if missing:
            sys.exit('単価の表の %r に、%s が無い' % (pattern, ', '.join(missing)))
    return rates


def rate_of(model, rates):
    for pattern, row in rates['models'].items():
        if fnmatch.fnmatch(model, pattern):
            return row
    return None


def is_subagent_file(path):
    return '/subagents/' in path.replace(os.sep, '/') or os.path.basename(path).startswith('agent-')


def usage_tokens(usage):
    """1 つの応答の usage を、5 種類のトークンに分ける。"""
    write = usage.get('cache_creation') or {}
    write_5m = write.get('ephemeral_5m_input_tokens') or 0
    write_1h = write.get('ephemeral_1h_input_tokens') or 0
    if not write:
        write_5m = usage.get('cache_creation_input_tokens') or 0
    return {'input': usage.get('input_tokens') or 0, 'output': usage.get('output_tokens') or 0,
            'cache_read': usage.get('cache_read_input_tokens') or 0,
            'cache_write_5m': write_5m, 'cache_write_1h': write_1h}


def human_text(record):
    """user の記録が、人が打った発言なら、その文面を返す。そうでなければ None。"""
    if record.get('isSidechain') or record.get('isMeta'):
        return None
    content = (record.get('message') or {}).get('content')
    if isinstance(content, str):
        text = content
    elif isinstance(content, list):
        blocks = [b for b in content if isinstance(b, dict)]
        if any(b.get('type') == 'tool_result' for b in blocks):
            return None
        text = '\n'.join(b.get('text', '') for b in blocks if b.get('type') == 'text')
    else:
        return None
    text = text.lstrip()
    if not text:
        return None
    if text.startswith('<system-reminder>') and 'task-notification' in text:
        return None
    if text.startswith(MACHINE_WRITTEN_PREFIXES):
        return None
    if any(mark in text[:width] for mark, width in OTHER_SESSION_MARKS):
        return None
    return text


def parse_time(stamp):
    return datetime.datetime.fromisoformat(stamp.replace('Z', '+00:00'))


def collect(folders, rules):
    tokens_by_role_model = collections.defaultdict(collections.Counter)
    seen_responses = set()
    human_times = []
    first = last = None
    for folder in folders:
        name = os.path.basename(folder)
        role = role_of(name, rules)
        for path in glob.glob(os.path.join(folder, '**', '*.jsonl'), recursive=True):
            subagent = is_subagent_file(path)
            with open(path, encoding='utf-8', errors='replace') as fp:
                for line in fp:
                    try:
                        record = json.loads(line)
                    except ValueError:
                        continue
                    if not isinstance(record, dict):
                        continue
                    stamp = record.get('timestamp')
                    kind = record.get('type')
                    if kind == 'assistant':
                        message = record.get('message') or {}
                        usage = message.get('usage')
                        if not usage:
                            continue
                        response_key = (message.get('id'), record.get('requestId'))
                        already_counted = response_key in seen_responses
                        if already_counted:
                            continue
                        seen_responses.add(response_key)
                        row = tokens_by_role_model[(role + ('(下請け)' if subagent else ''), message.get('model') or '?')]
                        row['responses'] += 1
                        row.update(usage_tokens(usage))
                        if stamp:
                            first = min(first, stamp) if first else stamp
                            last = max(last, stamp) if last else stamp
                    elif kind == 'user' and not subagent and stamp and human_text(record):
                        human_times.append(parse_time(stamp))
    return tokens_by_role_model, sorted(human_times), first, last


def cost_of(row, rate, per_tokens):
    return sum(row[k] * rate[k] for k in TOKEN_KEYS) / per_tokens


def human_hours_by_day(times, gap_minutes, tz):
    """発言の間隔が gap_minutes 以内なら、その間隔を、前の発言の日の作業時間に足す。"""
    gap = datetime.timedelta(minutes=gap_minutes)
    days = collections.OrderedDict()
    for i, t in enumerate(times):
        day = days.setdefault(t.astimezone(tz).date().isoformat(), {'messages': 0, 'hours': 0.0})
        day['messages'] += 1
        if i + 1 < len(times) and times[i + 1] - t <= gap:
            day['hours'] += (times[i + 1] - t).total_seconds() / 3600
    return days


def build_report(args):
    rules = load_role_rules(args)
    rates = load_rates(args.rates)
    folders = sorted({f for pattern in args.projects for f in glob.glob(os.path.join(args.root, pattern))
                      if os.path.isdir(f)})
    if not folders:
        sys.exit('対象のフォルダが無い: %s の下の %s' % (args.root, args.projects))
    tz = (datetime.timezone(datetime.timedelta(hours=args.utc_offset)) if args.utc_offset is not None
          else datetime.datetime.now().astimezone().tzinfo)
    tokens, human_times, first, last = collect(folders, rules)

    rows, unpriced = [], set()
    for (role, model), row in sorted(tokens.items()):
        item = {'role': role, 'model': model, 'responses': row['responses']}
        item.update({k: row[k] for k in TOKEN_KEYS})
        item['cost'] = None
        if rates:
            rate = rate_of(model, rates)
            if rate:
                item['cost'] = cost_of(row, rate, rates.get('per_tokens', 1000000))
            elif any(row[k] for k in TOKEN_KEYS):
                unpriced.add(model)
        rows.append(item)

    days = human_hours_by_day(human_times, args.gap_minutes, tz)
    human_hours = sum(d['hours'] for d in days.values())
    token_cost = sum(r['cost'] for r in rows if r['cost'] is not None) if rates else None
    token_cost_local = token_cost * args.fx if token_cost is not None and args.fx else None
    human_cost_local = human_hours * args.human_hourly_rate if args.human_hourly_rate else None
    total_local = (token_cost_local + human_cost_local
                   if token_cost_local is not None and human_cost_local is not None else None)
    return {
        'period': {'first': first, 'last': last},
        'folders': [{'folder': os.path.basename(f), 'role': role_of(os.path.basename(f), rules)} for f in folders],
        'settings': {'gap_minutes': args.gap_minutes, 'fx': args.fx, 'currency': args.currency,
                     'human_hourly_rate': args.human_hourly_rate, 'utc_offset': str(tz),
                     'rate_currency': rates.get('currency', 'USD') if rates else None},
        'by_role_model': rows,
        'unpriced_models': sorted(unpriced),
        'human': {'messages': len(human_times), 'hours': human_hours, 'by_day': days},
        'totals': {'token_cost': token_cost, 'token_cost_local': token_cost_local,
                   'human_cost_local': human_cost_local, 'total_local': total_local},
    }


def num(n):
    return '{:,}'.format(n)


def money(x, digits=2):
    return '—' if x is None else '{:,.{}f}'.format(x, digits)


def to_markdown(rep):
    s = rep['settings']
    cur = s['rate_currency'] or '単価なし'
    out = ['# セッションの記録の集計', '',
           '記録の期間: %s 〜 %s(応答の時刻。UTC)' % (rep['period']['first'], rep['period']['last']), '',
           '金額は、単価の表を掛けた見積もりで、実際の支払いではない。', '',
           '## トークン(役割 × モデル)', '',
           '| 役割 | モデル | 応答数 | 入力 | 出力 | キャッシュ読み | キャッシュ書き(5 分) | キャッシュ書き(1 時間) | 金額(%s) |' % cur,
           '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |']
    for r in rep['by_role_model']:
        out.append('| %s | %s | %s | %s | %s | %s | %s | %s | %s |' % (
            r['role'], r['model'], num(r['responses']), num(r['input']), num(r['output']), num(r['cache_read']),
            num(r['cache_write_5m']), num(r['cache_write_1h']), money(r['cost'])))
    total = {k: sum(r[k] for r in rep['by_role_model']) for k in ('responses',) + TOKEN_KEYS}
    out.append('| **合計** | | %s | %s | %s | %s | %s | %s | %s |' % (
        num(total['responses']), num(total['input']), num(total['output']), num(total['cache_read']),
        num(total['cache_write_5m']), num(total['cache_write_1h']), money(rep['totals']['token_cost'])))
    if rep['unpriced_models']:
        out += ['', '単価の表に無いモデル(金額に入っていない): ' + '、'.join(rep['unpriced_models'])]
    out += ['', '## 人の作業時間(日ごと)', '',
            '発言の間隔が %g 分以内なら、作業が続いていたと数えた。発言の無い間に読んでいた時間は、入っていない。'
            % s['gap_minutes'], '',
            '| 日(時差 %s) | 発言 | 作業時間(時間) |' % s['utc_offset'], '| --- | ---: | ---: |']
    for day, d in rep['human']['by_day'].items():
        out.append('| %s | %d | %.1f |' % (day, d['messages'], d['hours']))
    out.append('| **合計** | %d | %.1f |' % (rep['human']['messages'], rep['human']['hours']))
    t = rep['totals']
    out += ['', '## 合計', '', '| 項目 | 値 |', '| --- | ---: |',
            '| トークン(%s) | %s |' % (cur, money(t['token_cost'])),
            '| トークン(%s。為替 %s) | %s |' % (s['currency'], s['fx'] or '指定なし', money(t['token_cost_local'], 0)),
            '| 人の時間(%.1f 時間 × 時給 %s %s) | %s |' % (
                rep['human']['hours'], money(s['human_hourly_rate'], 0), s['currency'], money(t['human_cost_local'], 0)),
            '| 合計(%s) | %s |' % (s['currency'], money(t['total_local'], 0)),
            '', '## 対象のフォルダと役割', '']
    out += ['- `%s` → %s' % (f['folder'], f['role']) for f in rep['folders']]
    return '\n'.join(out) + '\n'


def main():
    args = parse_args()
    report = build_report(args)
    markdown = to_markdown(report)
    if args.md_out:
        with open(args.md_out, 'w', encoding='utf-8') as fp:
            fp.write(markdown)
    else:
        sys.stdout.write(markdown)
    if args.json_out:
        with open(args.json_out, 'w', encoding='utf-8') as fp:
            json.dump(report, fp, ensure_ascii=False, indent=2)
            fp.write('\n')


if __name__ == '__main__':
    main()
