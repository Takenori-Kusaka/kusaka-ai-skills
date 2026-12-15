#!/usr/bin/env python3
"""構成の定義(JSON)から、draw.io の構成図(.drawio)を作る。標準ライブラリだけで動く。

例:
  python3 build_drawio.py definition.json -o system.drawio
  python3 build_drawio.py definition.json -o system.drawio --icons my-icons.json

定義の書き方は references/definition-format.md、アイコンの名前は references/icons.md にある。
"""
import argparse
import html
import json
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
CELL_W, CELL_H = 190, 150
MARGIN_X, TITLE_H = 40, 56
NODE_HALF_W, NODE_TOP, NODE_BOTTOM = 62, 42, 66
GROUP_PAD, GROUP_PAD_TOP = 14, 28
INK, SUB_INK = '#232F3E', '#5A6B7B'
NOTE_FONT, LABEL_FONT = 14, 13
CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'

AWS_COLOR = {
    'compute': '#ED7100', 'containers': '#ED7100', 'database': '#C925D1', 'network': '#8C4FFF',
    'analytics': '#8C4FFF', 'security': '#DD344C', 'management': '#E7157B', 'integration': '#E7157B',
    'storage': '#7AA116', 'iot': '#7AA116', 'ml': '#01A88D', 'general': '#232F3D',
}
LABEL_BELOW = 'verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;whiteSpace=wrap;'
CONTAINER = 'container=1;pointerEvents=0;collapsible=0;recursiveResize=0;html=1;whiteSpace=wrap;'


def _aws_group(icon, stroke, font, extra=''):
    return ('outlineConnect=0;gradientColor=none;fontSize=12;fontStyle=0;shape=mxgraph.aws4.group;'
            'grIcon=mxgraph.aws4.%s;strokeColor=%s;fillColor=none;verticalAlign=top;align=left;spacingLeft=30;'
            'fontColor=%s;dashed=0;%s%s' % (icon, stroke, font, extra, CONTAINER))


def _dashed_group(color):
    return ('fillColor=none;strokeColor=%s;dashed=1;verticalAlign=top;align=left;spacingLeft=10;fontSize=12;'
            'fontColor=%s;%s' % (color, color, CONTAINER))


def _gcp_zone(fill):
    return ('sketch=0;rounded=1;absoluteArcSize=1;arcSize=2;strokeColor=none;gradientColor=none;shadow=0;dashed=0;'
            'fontSize=12;fontColor=#5F6368;align=left;verticalAlign=top;spacing=10;spacingTop=-4;fillColor=%s;%s'
            % (fill, CONTAINER))


GROUP_STYLE = {
    'aws-cloud': _aws_group('group_aws_cloud_alt', '#232F3E', '#232F3E'),
    'aws-region': _aws_group('group_region', '#00A4A6', '#147EBA', 'dashed=1;'),
    'aws-vpc': _aws_group('group_vpc2', '#8C4FFF', '#6B3FCC'),
    'aws-az': _dashed_group('#147EBA'),
    'aws-public-subnet': _aws_group('group_security_group', '#7AA116', '#248814', 'grStroke=0;fillColor=#F2F6E8;'),
    'aws-private-subnet': _aws_group('group_security_group', '#00A4A6', '#147EBA', 'grStroke=0;fillColor=#E6F6F7;'),
    'aws-datacenter': _aws_group('group_corporate_data_center', '#7D8998', '#5A6C86'),
    'gcp-project': _gcp_zone('#F6F6F6'),
    'gcp-region': _gcp_zone('#ECEFF1'),
    'gcp-vpc': _gcp_zone('#E3F2FD'),
    'gcp-zone': _gcp_zone('#FFF8E1'),
    'gcp-subnet': _gcp_zone('#EDE7F6'),
    'generic': _dashed_group('#5A6C86'),
}

# 提供元の公式のアイコンが無い部品の描き方。凡例に、この説明が出る
PLAIN_KINDS = {
    'actor': ('shape=umlActor;outlineConnect=0;fillColor=#ffffff;strokeColor=%s;' % INK + LABEL_BELOW, 28, 52,
              '人(利用者、運用者)'),
    'custom': ('rounded=1;arcSize=18;fillColor=#ffffff;strokeColor=%s;strokeWidth=1.5;html=1;whiteSpace=wrap;' % INK,
               124, 56, '自作の部品(実線の角丸)'),
    'external': ('rounded=1;arcSize=18;fillColor=#ffffff;strokeColor=%s;strokeWidth=1.5;dashed=1;html=1;'
                 'whiteSpace=wrap;' % INK, 124, 56, '管理の外にあるシステム(点線の角丸)'),
}
LINE_KINDS = {
    'main': {'label': '主な経路', 'color': INK, 'dashed': False},
    'sub': {'label': '補助の経路', 'color': '#6B7280', 'dashed': True},
}
SIDES = {'left': (0, 0.5), 'right': (1, 0.5), 'top': (0.5, 0), 'bottom': (0.5, 1)}


class DefinitionError(Exception):
    pass


def esc(text):
    return html.escape(text, quote=True)


def icon_style(spec, where):
    """アイコンの指定(辞書)を、(スタイル, 幅, 高さ) に直す。"""
    lib = spec.get('lib')
    if lib == 'aws4':
        color = AWS_COLOR.get(spec.get('category', 'general'))
        if color is None:
            raise DefinitionError('%s: aws4 の category は %s のどれか' % (where, '、'.join(sorted(AWS_COLOR))))
        if spec.get('form', 'service') == 'service':
            return ('sketch=0;outlineConnect=0;fontColor=%s;fillColor=%s;strokeColor=#ffffff;dashed=0;aspect=fixed;'
                    'shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.%s;' % (INK, color, spec['shape'])
                    + LABEL_BELOW, 48, 48)
        return ('sketch=0;outlineConnect=0;fontColor=%s;gradientColor=none;fillColor=%s;strokeColor=none;dashed=0;'
                'aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.%s;' % (INK, color, spec['shape'])
                + LABEL_BELOW, spec.get('w', 48), spec.get('h', 48))
    if lib == 'gcp2':
        return ('sketch=0;dashed=0;fillColor=#5184F3;strokeColor=none;shape=mxgraph.gcp2.hexIcon;prIcon=%s;'
                % spec['shape'] + LABEL_BELOW, 60, 53)
    if lib == 'image':
        return ('shape=image;aspect=fixed;imageAspect=0;image=%s;' % spec['image'] + LABEL_BELOW,
                spec.get('w', 48), spec.get('h', 48))
    raise DefinitionError('%s: アイコンの lib は aws4、gcp2、image のどれか(渡された値: %r)' % (where, lib))


def load_icons(extra_path):
    with open(os.path.join(HERE, 'icons.json'), encoding='utf-8') as fp:
        icons = json.load(fp)
    if extra_path:
        with open(extra_path, encoding='utf-8') as fp:
            icons.update(json.load(fp))
    return icons


def text_lines(items, width, font):
    lines = 0
    for item in items:
        plain = re.sub(r'<[^>]+>', '', item)
        used = sum(1.0 if ord(c) > 0x2E7F else 0.56 for c in plain) * font
        lines += max(1, math.ceil(used / width))
    return lines


class Page:
    def __init__(self, index, definition, icons):
        self.index, self.d, self.icons = index, definition, icons
        self.cells, self.abs = [], {}
        self.groups = {g['id']: g for g in definition.get('groups', [])}
        self.nodes = {n['id']: n for n in definition.get('nodes', [])}
        self.where = '%d 枚目(%s)' % (index + 1, definition.get('title', '題なし'))
        self._validate()

    def _validate(self):
        d = self.d
        if not d.get('title'):
            raise DefinitionError('%s: title が無い' % self.where)
        if len(self.nodes) != len(d.get('nodes', [])) or len(self.groups) != len(d.get('groups', [])):
            raise DefinitionError('%s: nodes か groups に、同じ id が 2 つある' % self.where)
        if set(self.nodes) & set(self.groups):
            raise DefinitionError('%s: nodes と groups で、同じ id を使っている' % self.where)
        for g in self.groups.values():
            if g.get('kind', 'generic') not in GROUP_STYLE:
                raise DefinitionError('%s: group %s の kind は %s のどれか'
                                      % (self.where, g['id'], '、'.join(sorted(GROUP_STYLE))))
            if g.get('parent') and g['parent'] not in self.groups:
                raise DefinitionError('%s: group %s の parent %s が無い' % (self.where, g['id'], g['parent']))
        for n in self.nodes.values():
            for key in ('label', 'icon', 'col', 'row'):
                if key not in n:
                    raise DefinitionError('%s: node %s に %s が無い' % (self.where, n['id'], key))
            if n.get('group') and n['group'] not in self.groups:
                raise DefinitionError('%s: node %s の group %s が無い' % (self.where, n['id'], n['group']))
        for e in d.get('edges', []):
            for end in ('from', 'to'):
                if e.get(end) not in self.nodes:
                    raise DefinitionError('%s: edge の %s が、nodes に無い: %r' % (self.where, end, e.get(end)))
            if e.get('kind', 'main') not in self.line_kinds():
                raise DefinitionError('%s: edge の kind %r が、main、sub、lines のどれでもない' % (self.where, e['kind']))

    def line_kinds(self):
        kinds = dict(LINE_KINDS)
        for name, spec in self.d.get('lines', {}).items():
            kinds[name] = {'label': spec['label'], 'color': spec.get('color', '#6B7280'),
                           'dashed': spec.get('dashed', True)}
        return kinds

    # ---- 配置
    def center(self, node):
        return (MARGIN_X + (node['col'] + 0.5) * CELL_W, TITLE_H + (node['row'] + 0.5) * CELL_H)

    def group_box(self, gid):
        boxes = []
        for n in self.nodes.values():
            if n.get('group') == gid:
                cx, cy = self.center(n)
                boxes.append((cx - NODE_HALF_W, cy - NODE_TOP, cx + NODE_HALF_W, cy + NODE_BOTTOM))
        boxes += [self.group_box(g['id']) for g in self.groups.values() if g.get('parent') == gid]
        if not boxes:
            raise DefinitionError('%s: group %s の中に、何も無い' % (self.where, gid))
        return (min(b[0] for b in boxes) - GROUP_PAD, min(b[1] for b in boxes) - GROUP_PAD_TOP,
                max(b[2] for b in boxes) + GROUP_PAD, max(b[3] for b in boxes) + GROUP_PAD)

    def vertex(self, cid, value, style, x, y, w, h, parent=None):
        px, py = self.abs[parent][:2] if parent else (0, 0)
        self.abs[cid] = (x, y, w, h)
        self.cells.append('<mxCell id="%s" value="%s" style="%s" vertex="1" parent="%s">'
                          '<mxGeometry x="%g" y="%g" width="%g" height="%g" as="geometry"/></mxCell>'
                          % (cid, esc(value), esc(style), parent or '1', x - px, y - py, w, h))

    def add_groups(self, parent=None):
        for g in self.groups.values():
            if g.get('parent') == parent:
                x1, y1, x2, y2 = self.group_box(g['id'])
                self.vertex('g-' + g['id'], g.get('label', ''), GROUP_STYLE[g.get('kind', 'generic')],
                            x1, y1, x2 - x1, y2 - y1, 'g-' + parent if parent else None)
                self.add_groups(g['id'])

    def add_nodes(self):
        self.plain_used = []
        for n in self.nodes.values():
            icon = n['icon']
            where = '%s: node %s' % (self.where, n['id'])
            label = n['label'] + ('<br><font color="%s" style="font-size:12px">%s</font>' % (SUB_INK, n['sub'])
                                  if n.get('sub') else '')
            if isinstance(icon, str) and icon in PLAIN_KINDS:
                style, w, h, _ = PLAIN_KINDS[icon]
                if icon not in self.plain_used:
                    self.plain_used.append(icon)
            else:
                if isinstance(icon, str):
                    if icon not in self.icons:
                        raise DefinitionError('%s の icon %r が、icons.json にも --icons のファイルにも無い' % (where, icon))
                    icon = self.icons[icon]
                style, w, h = icon_style(icon, where)
            style += 'fontSize=%d;fontColor=%s;' % (LABEL_FONT, INK)
            if 'verticalLabelPosition' in style:
                style += 'labelWidth=%d;' % (2 * NODE_HALF_W + 30)
            cx, cy = self.center(n)
            self.vertex('n-' + n['id'], label, style, cx - w / 2, cy - h / 2, w, h,
                        'g-' + n['group'] if n.get('group') else None)

    def add_edges(self):
        kinds = self.line_kinds()
        self.kinds_used, self.unconfirmed = [], []
        for i, e in enumerate(self.d.get('edges', [])):
            a, b = self.nodes[e['from']], self.nodes[e['to']]
            if e.get('status') == 'unconfirmed':
                self.unconfirmed.append('未確認: %s から %s への経路%s'
                                        % (a['label'], b['label'], '(%s)' % e['label'] if e.get('label') else ''))
                continue
            kind = e.get('kind', 'main')
            if kind not in self.kinds_used:
                self.kinds_used.append(kind)
            spec = kinds[kind]
            (ax, ay), (bx, by) = self.center(a), self.center(b)
            toward = 'right' if bx >= ax else 'left'
            away = 'left' if bx >= ax else 'right'
            if by == ay:
                sides = (toward, away)
            elif bx == ax:
                sides = ('bottom', 'top') if by > ay else ('top', 'bottom')
            else:
                sides = (toward, 'top') if by > ay else ('top', away)
            ex, en = SIDES[e.get('exit', sides[0])], SIDES[e.get('entry', sides[1])]
            style = ('edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;jettySize=auto;orthogonalLoop=1;strokeColor=%s;'
                     'fontSize=%d;fontColor=%s;labelBackgroundColor=#ffffff;exitX=%g;exitY=%g;exitDx=0;exitDy=0;'
                     'entryX=%g;entryY=%g;entryDx=0;entryDy=0;'
                     % (spec['color'], LABEL_FONT, spec['color'], ex[0], ex[1], en[0], en[1]))
            style += ('strokeWidth=1.5;dashed=1;endArrow=open;endSize=7;' if spec['dashed']
                      else 'strokeWidth=2;endArrow=open;endSize=9;')
            if e.get('both'):
                style += 'startArrow=open;startSize=7;'
            label = ' '.join(x for x in (CIRCLED[e['step'] - 1] if e.get('step') else '', e.get('label', '')) if x)
            points = ''.join('<mxPoint x="%g" y="%g"/>' % (MARGIN_X + (c + 0.5) * CELL_W, TITLE_H + (r + 0.5) * CELL_H)
                             for c, r in e.get('via', []))
            self.cells.append(
                '<mxCell id="e-%d" value="%s" style="%s" edge="1" parent="1" source="n-%s" target="n-%s">'
                '<mxGeometry x="%g" relative="1" as="geometry">%s</mxGeometry></mxCell>'
                % (i + 1, esc(label), esc(style), e['from'], e['to'], 0 if ax == bx or ay == by else 0.5,
                   '<Array as="points">%s</Array>' % points if points else ''))

    def add_panels(self, top, width):
        """図の下の欄。左に、番号つきの流れ。右に、凡例と注記。"""
        kinds = self.line_kinds()
        steps = sorted((e for e in self.d.get('edges', []) if e.get('step') and e.get('flow')
                        and e.get('status') != 'unconfirmed'), key=lambda e: e['step'])
        flow = ['%s %s' % (CIRCLED[e['step'] - 1], e['flow']) for e in steps]
        legend = ['<font color="%s"><b>%s</b></font> %s' % (kinds[k]['color'], '- - ▶' if kinds[k]['dashed'] else '━▶',
                                                             kinds[k]['label']) for k in self.kinds_used]
        legend += [PLAIN_KINDS[k][3] for k in self.plain_used]
        notes = ['・' + n for n in list(self.d.get('notes', [])) + self.unconfirmed]
        right = ['<b>凡例</b>', '　'.join(legend)] + (['<b>注記</b>'] + notes if notes else [])
        left = ['<b>流れ</b>'] + flow if flow else []
        inner = width - 2 * MARGIN_X
        left_w = 0.42 * inner if left else 0
        right_w = inner - left_w - (10 if left else 0)
        rows = max(text_lines(left, left_w - 24, NOTE_FONT) if left else 0, text_lines(right, right_w - 24, NOTE_FONT))
        height = rows * NOTE_FONT * 1.3 + 16
        style = ('rounded=1;arcSize=4;fillColor=#F7F8FA;strokeColor=#AAB7B8;html=1;whiteSpace=wrap;align=left;'
                 'verticalAlign=top;fontSize=%d;fontColor=%s;spacingLeft=10;spacingRight=8;spacingTop=4;' % (NOTE_FONT, INK))
        if left:
            self.vertex('x-flow', '<br>'.join(left), style, MARGIN_X, top, left_w, height)
        self.vertex('x-legend', '<br>'.join(right), style, MARGIN_X + left_w + (10 if left else 0), top, right_w, height)
        return top + height

    def xml(self):
        cols = max(n['col'] for n in self.nodes.values()) + 1
        rows = max(n['row'] for n in self.nodes.values()) + 1
        width = max(2 * MARGIN_X + cols * CELL_W, 760)
        title = '<b>%s</b>' % self.d['title']
        if self.d.get('subtitle'):
            title += '　<font style="font-size:13px" color="%s">%s</font>' % (SUB_INK, self.d['subtitle'])
        self.vertex('x-title', title, 'text;html=1;whiteSpace=wrap;strokeColor=none;fillColor=none;align=left;'
                    'verticalAlign=middle;fontSize=18;fontColor=%s;' % INK, MARGIN_X, 6, width - 2 * MARGIN_X, 32)
        self.add_groups()
        self.add_nodes()
        self.add_edges()
        bottom = max(y + h for cid, (x, y, w, h) in self.abs.items() if cid != 'x-title')
        height = self.add_panels(max(bottom, TITLE_H + rows * CELL_H) + 16, width) + 12
        background = ('<mxCell id="x-bg" value="" style="rounded=0;fillColor=#ffffff;strokeColor=none;" vertex="1" '
                      'parent="1"><mxGeometry x="0" y="0" width="%g" height="%g" as="geometry"/></mxCell>' % (width, height))
        return ('<diagram id="p%d" name="%s"><mxGraphModel dx="1400" dy="900" grid="0" guides="1" tooltips="1" connect="1" '
                'arrows="1" fold="1" page="1" pageScale="1" pageWidth="%g" pageHeight="%g" math="0" shadow="0" '
                'background="#ffffff"><root><mxCell id="0"/><mxCell id="1" parent="0"/>%s%s</root></mxGraphModel></diagram>'
                % (self.index + 1, esc(self.d['title']), width, height, background, ''.join(self.cells)))


def main():
    parser = argparse.ArgumentParser(
        description='構成の定義(JSON)から、draw.io の構成図(.drawio)を作る。',
        epilog='定義に "pages" の配列があれば、1 つの要素を 1 枚のシートにする。無ければ、定義の全体を 1 枚にする。'
               'status が unconfirmed の経路は、線にせず、注記に書く。')
    parser.add_argument('definition', help='構成の定義の JSON')
    parser.add_argument('-o', '--out', required=True, metavar='FILE', help='出力する .drawio')
    parser.add_argument('--icons', metavar='FILE', help='足すアイコンの対応表の JSON(icons.json と同じ形。同じキーは上書き)')
    args = parser.parse_args()
    with open(args.definition, encoding='utf-8') as fp:
        definition = json.load(fp)
    try:
        icons = load_icons(args.icons)
        pages = [Page(i, d, icons).xml() for i, d in enumerate(definition.get('pages', [definition]))]
    except DefinitionError as err:
        sys.exit('定義の誤り: %s' % err)
    with open(args.out, 'w', encoding='utf-8') as fp:
        fp.write('<mxfile host="app.diagrams.net" type="device">%s</mxfile>\n' % ''.join(pages))
    print('%s: %d 枚' % (args.out, len(pages)))


if __name__ == '__main__':
    main()
