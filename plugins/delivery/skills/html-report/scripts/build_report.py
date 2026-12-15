#!/usr/bin/env python3
"""レポートの雛形の HTML の印を、元の文書(Markdown)の表に置き換える。標準ライブラリだけで動く。

印の書き方(雛形の中に、1 行で書く。パスは雛形のフォルダからの相対):
  <!-- table: <元の文書>#<見出しの文> -->       見出しの下の、最初の表
  <!-- table: <元の文書>#<見出しの文> 2 -->     見出しの下の、2 番目の表

表は、横に送れる枠(div.table-wrap)に入れ、data-source に出どころを書く。
右寄せの列(|---:|)のセルには class="num" を付ける。
見出しか表が見つからなければ、何も書かずに終了コード 1 で終わる。

例:
  python3 build_report.py report.template.html report.html
"""
import argparse
import html
import re
import sys
from pathlib import Path

MARK = re.compile(r'<!--\s*table:\s*(?P<src>[^#]+?)#(?P<heading>.+?)(?:\s+(?P<nth>\d+))?\s*-->')
HEADING = re.compile(r'^(#{1,6})\s+(.*?)\s*#*\s*$')


def split_row(line):
    cells, cur, escaped = [], '', False
    for ch in line.strip().strip('|'):
        if escaped:
            cur += ch
            escaped = False
        elif ch == '\\':
            escaped = True
        elif ch == '|':
            cells.append(cur.strip())
            cur = ''
        else:
            cur += ch
    cells.append(cur.strip())
    return cells


def inline(text):
    parts = re.split(r'(`[^`]*`)', text)
    out = []
    for part in parts:
        if part.startswith('`') and part.endswith('`') and len(part) >= 2:
            out.append(f'<code>{html.escape(part[1:-1])}</code>')
            continue
        part = html.escape(part)
        part = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', part)
        part = re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', r'<a href="\2">\1</a>', part)
        out.append(part)
    return ''.join(out)


def tables_under(lines, heading):
    start = level = None
    for i, line in enumerate(lines):
        found = HEADING.match(line)
        if found and found.group(2) == heading:
            start, level = i + 1, len(found.group(1))
            break
    if start is None:
        return None
    tables, current = [], []
    for line in lines[start:]:
        found = HEADING.match(line)
        if found and len(found.group(1)) <= level:
            break
        if line.lstrip().startswith('|'):
            current.append(line)
        elif current:
            tables.append(current)
            current = []
    if current:
        tables.append(current)
    return tables


def to_html(rows, source):
    header, rule, body = split_row(rows[0]), split_row(rows[1]), [split_row(r) for r in rows[2:]]
    right = [cell.endswith(':') and not cell.startswith(':') for cell in rule]
    cls = lambda i: ' class="num"' if i < len(right) and right[i] else ''  # noqa: E731
    out = [f'<div class="table-wrap"><table data-source="{html.escape(source)}">', '<thead><tr>']
    out += [f'<th{cls(i)}>{inline(c)}</th>' for i, c in enumerate(header)]
    out.append('</tr></thead><tbody>')
    for row in body:
        out.append('<tr>' + ''.join(f'<td{cls(i)}>{inline(c)}</td>' for i, c in enumerate(row)) + '</tr>')
    out.append('</tbody></table></div>')
    return '\n'.join(out)


def build(template_path):
    base = template_path.parent
    errors = []

    def replace(match):
        src, heading, nth = match['src'].strip(), match['heading'].strip(), int(match['nth'] or 1)
        path = base / src
        if not path.is_file():
            errors.append(f'元の文書が無い: {src}')
            return match[0]
        tables = tables_under(path.read_text(encoding='utf-8').splitlines(), heading)
        if tables is None:
            errors.append(f'見出しが無い: {src}#{heading}')
            return match[0]
        if len(tables) < nth or len(tables[nth - 1]) < 2:
            errors.append(f'表が無い: {src}#{heading} の {nth} 番目')
            return match[0]
        return to_html(tables[nth - 1], f'{src}#{heading}')

    text = MARK.sub(replace, template_path.read_text(encoding='utf-8'))
    return text, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('template', type=Path, help='印を含む雛形の HTML')
    parser.add_argument('output', type=Path, help='書き出す HTML(雛形と同じフォルダに置くと、相対のパスが崩れない)')
    args = parser.parse_args()
    text, errors = build(args.template)
    if errors:
        for line in errors:
            print(f'誤り: {line}')
        return 1
    args.output.write_text(text, encoding='utf-8')
    print(f'書いた: {args.output}(表 {len(MARK.findall(args.template.read_text(encoding="utf-8")))} 個)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
