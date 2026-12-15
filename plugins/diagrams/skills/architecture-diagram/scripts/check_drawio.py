#!/usr/bin/env python3
"""draw.io の構成図(.drawio)を、機械で検査する。標準ライブラリだけで動く。

例:
  python3 check_drawio.py system.drawio --definition definition.json --display-width 720

build_drawio.py が作ったファイルを前提にする(図形の id が n-、g-、e-、x- で始まる)。
手で描いたファイルでは、id の前置きが無い図形を、すべて部品として数える。
"""
import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET

OFFICIAL = ('mxgraph.aws4.', 'mxgraph.gcp2.', 'mxgraph.azure', 'mxgraph.gcp', 'shape=image')


def parse_args():
    parser = argparse.ArgumentParser(
        description='構成図(.drawio)を検査する。誤りが 1 つでもあれば、終了コードは 1。',
        epilog='誤り: ラベルの無い図形、端がつながっていない線、定義にあって図に無い部品と経路、兄弟の枠の重なり。'
               '注意(終了コードに入れない): 公式の図形でない部品の一覧、主な経路の交差の疑い、縮めたときの字の大きさ。'
               '圧縮して保存した .drawio は読めない(draw.io の「圧縮」を外して保存する)。')
    parser.add_argument('drawio', help='検査する .drawio')
    parser.add_argument('--definition', metavar='FILE', help='構成の定義の JSON。渡すと、定義と図を突き合わせる')
    parser.add_argument('--display-width', type=float, metavar='PX',
                        help='資料に載せるときの幅(ピクセル)。渡すと、縮めた後の字の大きさを計算する')
    parser.add_argument('--min-font', type=float, default=9, metavar='PX',
                        help='縮めた後の字の大きさの下限(既定: 9。この値は、この道具が置いた仮の値)')
    return parser.parse_args()


def absolute_boxes(cells):
    boxes = {}

    def box(cid):
        if cid in boxes:
            return boxes[cid]
        cell = cells[cid]
        geo = cell.find('mxGeometry')
        if geo is None or cell.get('vertex') != '1':
            return None
        x, y = float(geo.get('x', 0)), float(geo.get('y', 0))
        parent = box(cell.get('parent')) if cell.get('parent') in cells else None
        if parent:
            x, y = x + parent[0], y + parent[1]
        boxes[cid] = (x, y, float(geo.get('width', 0)), float(geo.get('height', 0)))
        return boxes[cid]

    for cid in cells:
        box(cid)
    return boxes


def crosses(p1, p2, p3, p4):
    def side(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if len({p1, p2, p3, p4}) < 4:
        return False
    return side(p1, p2, p3) * side(p1, p2, p4) < 0 and side(p3, p4, p1) * side(p3, p4, p2) < 0


def check_page(diagram, definition, args):
    errors, warnings = [], []
    model = diagram.find('mxGraphModel')
    if model is None:
        return ['中身を読めない(圧縮して保存されている)'], []
    cells = {c.get('id'): c for c in model.iter('mxCell')}
    boxes = absolute_boxes(cells)
    vertices = [c for c in cells.values() if c.get('vertex') == '1' and not c.get('id').startswith('x-')]
    groups = [c for c in vertices if 'container=1' in (c.get('style') or '')]
    parts = [c for c in vertices if c not in groups]
    edges = [c for c in cells.values() if c.get('edge') == '1']

    def name(cell):
        text = re.sub(r'<[^>]+>', ' ', cell.get('value') or '').strip()
        return text or cell.get('id')

    for cell in vertices:
        if not re.sub(r'<[^>]+>', '', cell.get('value') or '').strip():
            errors.append('ラベルの無い図形: %s' % cell.get('id'))
    for edge in edges:
        for end in ('source', 'target'):
            if edge.get(end) not in cells:
                errors.append('端がつながっていない線: %s(%s が無い)' % (edge.get('id'), end))

    plain = [name(c) for c in parts if not any(mark in (c.get('style') or '') for mark in OFFICIAL)]
    if plain:
        warnings.append('公式の図形でない部品が %d 個: %s(提供元の公式のアイコンが無いことを、1 つずつ確かめる)'
                        % (len(plain), '、'.join(plain)))

    by_parent = {}
    for g in groups:
        by_parent.setdefault(g.get('parent'), []).append(g)
    for siblings in by_parent.values():
        for i, a in enumerate(siblings):
            for b in siblings[i + 1:]:
                ax, ay, aw, ah = boxes[a.get('id')]
                bx, by, bw, bh = boxes[b.get('id')]
                if ax < bx + bw and bx < ax + aw and ay < by + bh and by < ay + ah:
                    errors.append('兄弟の枠が重なっている: %s と %s' % (name(a), name(b)))

    def center(cid):
        x, y, w, h = boxes[cid]
        return (x + w / 2, y + h / 2)

    solid = [e for e in edges if 'dashed=1' not in (e.get('style') or '')
             and e.get('source') in boxes and e.get('target') in boxes and not e.findall('.//Array')]
    for i, a in enumerate(solid):
        for b in solid[i + 1:]:
            if crosses(center(a.get('source')), center(a.get('target')), center(b.get('source')), center(b.get('target'))):
                warnings.append('主な経路が交差している疑い: %s と %s(図形の中心どうしを結んだ線で判定した。画像で確かめる)'
                                % (a.get('id'), b.get('id')))

    if args.display_width:
        width = float(model.get('pageWidth', 0)) or max(b[0] + b[2] for b in boxes.values())
        sizes = [float(s) for c in cells.values() for s in re.findall(r'font-?[sS]ize[=:](\d+(?:\.\d+)?)',
                                                                      (c.get('style') or '') + (c.get('value') or ''))]
        if sizes and width > args.display_width:
            shown = min(sizes) * args.display_width / width
            if shown < args.min_font:
                warnings.append('幅 %g に縮めると、最も小さい字が約 %.1f px になる(下限 %g)。図を分けるか、載せる幅を広げる'
                                % (args.display_width, shown, args.min_font))

    if definition is not None:
        ids = set(cells)
        for n in definition.get('nodes', []):
            if 'n-' + n['id'] not in ids:
                errors.append('定義にあって、図に無い部品: %s(%s)' % (n['id'], n.get('label', '')))
        for g in definition.get('groups', []):
            if 'g-' + g['id'] not in ids:
                errors.append('定義にあって、図に無い枠: %s(%s)' % (g['id'], g.get('label', '')))
        drawn = {(e.get('source'), e.get('target')) for e in edges}
        for e in definition.get('edges', []):
            pair = ('n-' + e['from'], 'n-' + e['to'])
            if e.get('status') == 'unconfirmed':
                if pair in drawn:
                    errors.append('未確認の経路が、線になっている: %s から %s' % (e['from'], e['to']))
            elif pair not in drawn:
                errors.append('定義にあって、図に無い経路: %s から %s' % (e['from'], e['to']))
        defined = {'n-' + n['id'] for n in definition.get('nodes', [])}
        for cell in parts:
            if cell.get('id') not in defined:
                errors.append('図にあって、定義に無い部品: %s' % name(cell))
    return errors, warnings


def main():
    args = parse_args()
    root = ET.parse(args.drawio).getroot()
    diagrams = root.findall('diagram')
    pages = None
    if args.definition:
        with open(args.definition, encoding='utf-8') as fp:
            definition = json.load(fp)
        pages = definition.get('pages', [definition])
        if len(pages) != len(diagrams):
            print('誤り: 定義は %d 枚、図は %d 枚' % (len(pages), len(diagrams)))
            sys.exit(1)
    failed = False
    for i, diagram in enumerate(diagrams):
        errors, warnings = check_page(diagram, pages[i] if pages else None, args)
        print('## %d 枚目: %s' % (i + 1, diagram.get('name')))
        for line in errors:
            print('誤り: ' + line)
        for line in warnings:
            print('注意: ' + line)
        if not errors and not warnings:
            print('指摘なし')
        failed = failed or bool(errors)
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
