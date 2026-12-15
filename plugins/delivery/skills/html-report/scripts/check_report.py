#!/usr/bin/env python3
"""書き出した HTML のレポートを、描画の前に機械で検査する。標準ライブラリだけで動く。

検査すること(1 件でもあれば、終了コード 1):
  - 中身の無い表のセル(画像も文字も無い th、td)
  - 中身の無いかっこ: 半角と全角の丸かっこ、「」、[]、【】
  - 置き換わっていない印: <!-- table: ... --> と {{ ... }}
  - 手元のファイルを指す src、href のうち、ファイルが無いもの
  - alt の無い img

見た目(はみ出し、重なり、縮小で読めない字)は、この検査では見ない。shoot_pages.py で画像にして見る。

例:
  python3 check_report.py report.html
"""
import argparse
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlparse

EMPTY_BRACKETS = re.compile(r'\(\s*\)|（\s*）|「\s*」|\[\s*\]|【\s*】')
LEFTOVER = re.compile(r'<!--\s*table:.*?-->|\{\{.*?\}\}')
SKIP_TEXT = {'script', 'style', 'code', 'pre'}


class Scan(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.cell, self.errors, self.refs = [], None, [], []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        line = self.getpos()[0]
        if tag in ('td', 'th'):
            self.cell = {'line': line, 'tag': tag, 'filled': False}
        elif self.cell is not None and tag in ('img', 'svg', 'input'):
            self.cell['filled'] = True
        if tag == 'img' and not attrs.get('alt'):
            self.errors.append(f'{line} 行: img に alt が無い({attrs.get("src")})')
        for key in ('src', 'href'):
            if attrs.get(key):
                self.refs.append((line, attrs[key]))
        if tag not in ('img', 'br', 'hr', 'meta', 'link', 'input'):
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in ('td', 'th') and self.cell is not None:
            if not self.cell['filled']:
                self.errors.append(f'{self.cell["line"]} 行: 中身の無い {self.cell["tag"]}')
            self.cell = None
        while self.stack and self.stack.pop() != tag:
            pass

    def handle_data(self, data):
        if self.cell is not None and data.strip():
            self.cell['filled'] = True
        if SKIP_TEXT & set(self.stack):
            return
        for found in EMPTY_BRACKETS.finditer(data):
            self.errors.append(f'{self.getpos()[0]} 行: 中身の無いかっこ「{found[0]}」')


def check(path):
    text = path.read_text(encoding='utf-8')
    scan = Scan()
    scan.feed(text)
    errors = list(scan.errors)
    for found in LEFTOVER.finditer(text):
        errors.append(f'{text.count(chr(10), 0, found.start()) + 1} 行: 置き換わっていない印「{found[0][:60]}」')
    for line, ref in scan.refs:
        parsed = urlparse(ref)
        if parsed.scheme in ('http', 'https', 'data', 'mailto') or ref.startswith('#'):
            continue
        target = Path(unquote(parsed.path)) if parsed.scheme == 'file' else path.parent / unquote(parsed.path)
        if parsed.path and not target.exists():
            errors.append(f'{line} 行: 指しているファイルが無い: {ref}')
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('report', type=Path, help='検査する HTML')
    args = parser.parse_args()
    errors = check(args.report)
    for line in errors:
        print(f'誤り: {line}')
    print(f'{args.report}: 誤り {len(errors)} 件')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
