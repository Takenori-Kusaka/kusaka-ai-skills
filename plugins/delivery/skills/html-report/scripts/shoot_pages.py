# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow>=10"]
# ///
"""HTML のレポートを、ヘッドレスのブラウザで、幅ごとに全ページの画像にし、縦に切って、横のはみ出しを調べる。

撮影とはみ出しの検査は、標準ライブラリとブラウザ(Chrome、Chromium、Edge)で動く。
画像を切る処理は Pillow に依る。Pillow が無ければ、uv で依存を入れて実行する:
  uv run scripts/shoot_pages.py report.html --out shots

出力(--out のフォルダ):
  <名前>-w<幅>-NN.png   切った画像。上から順に番号を付ける
終了コード: はみ出しがあるか、ページが窓より長くて下が切れたら 1。

WSL から Windows のブラウザを使うときは、レポートのフォルダを Windows の一時フォルダに写してから撮る
(Windows のブラウザは、WSL の中のパスを開けない)。

例:
  uv run scripts/shoot_pages.py report.html --out shots --widths 1280,390
  uv run scripts/shoot_pages.py report.html --out shots --browser /usr/bin/chromium
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

CANDIDATES = [
    'chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'microsoft-edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe',
    '/mnt/c/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/mnt/c/Program Files/Microsoft/Edge/Application/msedge.exe',
]
PROBE = """<script>(function(){var w=document.documentElement.clientWidth,hits=[];
document.querySelectorAll('body *').forEach(function(e){var r=e.getBoundingClientRect();if(r.right<=w+1||hits.length>=10)return;
for(var p=e.parentElement;p;p=p.parentElement){var o=getComputedStyle(p).overflowX;if(o!=='visible')return;}
hits.push(e.tagName.toLowerCase()+(e.className?'.'+String(e.className).split(' ')[0]:'')+' '+(e.textContent||'').trim().slice(0,40));});
parent.postMessage(JSON.stringify({scroll:document.documentElement.scrollWidth,width:w,hits:hits}),'*');})();</script>"""
FRAME = """<!doctype html><html><body style="margin:0"><iframe src="{src}" scrolling="no"
style="border:0;display:block;width:{width}px;height:{height}px"></iframe><script>addEventListener('message',function(e){{
var p=document.createElement('pre');p.id='__probe';p.textContent=e.data;document.body.appendChild(p);}});</script></body></html>"""
WINDOW_MIN = 800


def find_browser(given):
    if given:
        return given
    for name in CANDIDATES:
        found = shutil.which(name) or (name if Path(name).is_file() else None)
        if found:
            return found
    sys.exit('ブラウザが見つからない。--browser で、Chrome、Chromium、Edge の実行ファイルを指す')


def is_windows(browser):
    return browser.lower().endswith('.exe') and browser.startswith('/mnt/')


def wslpath(flag, path):
    return subprocess.run(['wslpath', flag, str(path)], check=True, capture_output=True, text=True).stdout.strip()


def workdir(browser):
    if not is_windows(browser):
        return Path(tempfile.mkdtemp(prefix='html-report-'))
    temp = subprocess.run(['cmd.exe', '/c', 'echo %TEMP%'], capture_output=True, text=True, cwd='/mnt/c').stdout.strip()
    return Path(tempfile.mkdtemp(prefix='html-report-', dir=wslpath('-u', temp)))


def url_of(browser, path):
    return 'file:///' + wslpath('-m', path) if is_windows(browser) else path.resolve().as_uri()


def native(browser, path):
    return wslpath('-w', path) if is_windows(browser) else str(path)


def run(browser, cwd, *args):
    cmd = [browser, '--headless=new', '--disable-gpu', '--hide-scrollbars', *args]
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=180)


def framed(work, page, width, height):
    """幅を、枠(iframe)の幅で決める。ブラウザの窓には最小の幅があり、狭い幅を窓の大きさでは作れないことがある。"""
    frame = work / f'frame-{page.stem}-{width}.html'
    frame.write_text(FRAME.format(src=page.relative_to(work).as_posix(), width=width, height=height), encoding='utf-8')
    return frame


def window(width, height):
    return f'--window-size={max(width, WINDOW_MIN)},{height + 20}'


def probe(browser, work, page, width, height):
    probe_page = page.with_name(page.stem + '.probe.html')
    text = page.read_text(encoding='utf-8')
    probe_page.write_text(text.replace('</body>', PROBE + '</body>') if '</body>' in text else text + PROBE, encoding='utf-8')
    frame = framed(work, probe_page, width, height)
    out = run(browser, work, window(width, height), '--virtual-time-budget=3000', '--dump-dom', url_of(browser, frame)).stdout
    found = re.search(r'<pre id="__probe">(.*?)</pre>', out, re.S)
    if not found:
        return None
    return json.loads(found[1].replace('&quot;', '"').replace('&lt;', '<').replace('&gt;', '>').replace('&amp;', '&'))


def slice_image(shot, out_dir, stem, width, height, tile):
    try:
        from PIL import Image, ImageChops
    except ImportError:
        sys.exit('Pillow が無い。uv run scripts/shoot_pages.py ... で実行する')
    img = Image.open(shot).convert('RGB').crop((0, 0, width, height))
    background = img.getpixel((0, img.height - 1))
    box = ImageChops.difference(img, Image.new('RGB', img.size, background)).getbbox()
    bottom = box[3] if box else 0
    names = []
    for n, top in enumerate(range(0, bottom, tile), start=1):
        name = out_dir / f'{stem}-w{width}-{n:02d}.png'
        img.crop((0, top, img.width, min(top + tile, bottom))).save(name)
        names.append(name)
    return bottom, img.height, names


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('report', type=Path, help='撮る HTML。同じフォルダの画像や CSS も一緒に写す')
    parser.add_argument('--out', type=Path, required=True, help='切った画像を書くフォルダ')
    parser.add_argument('--widths', default='1280,390', help='撮る窓の幅(px、カンマ区切り)。既定は 1280,390')
    parser.add_argument('--height', type=int, default=12000, help='窓の高さ(px)。ページより長くする。既定は 12000')
    parser.add_argument('--tile', type=int, default=1600, help='切る高さ(px)。既定は 1600')
    parser.add_argument('--browser', help='ブラウザの実行ファイル。省くと、よくある場所を順に探す')
    args = parser.parse_args()

    browser = find_browser(args.browser)
    args.out.mkdir(parents=True, exist_ok=True)
    work = workdir(browser)
    failed = False
    try:
        copy = work / 'report'
        shutil.copytree(args.report.resolve().parent, copy)
        page = copy / args.report.name
        print(f'ブラウザ: {browser}')
        for width in (int(w) for w in args.widths.split(',')):
            shot = work / f'full-{width}.png'
            frame = framed(work, page, width, args.height)
            run(browser, work, window(width, args.height), '--virtual-time-budget=3000',
                f'--screenshot={native(browser, shot)}', url_of(browser, frame))
            if not shot.is_file():
                print(f'幅 {width}: 画像ができなかった')
                failed = True
                continue
            bottom, height, names = slice_image(shot, args.out, args.report.stem, width, args.height, args.tile)
            print(f'幅 {width}: ページの高さ {bottom}px、{len(names)} 枚({names[0].name if names else "-"} から)')
            if bottom >= height - 1:
                print(f'  ページが窓の高さ({height}px)より長いかもしれない。--height を大きくして撮り直す')
                failed = True
            result = probe(browser, work, page, width, args.height)
            if result is None:
                print('  はみ出しの検査: 結果を読めなかった(確かめていない)')
            elif result['width'] != width:
                failed = True
                print(f'  はみ出しの検査: 幅が {result["width"]}px になり、{width}px で調べられなかった')
            elif result['scroll'] > result['width'] or result['hits']:
                failed = True
                print(f'  はみ出し: ページの幅 {result["scroll"]}px > 窓 {result["width"]}px')
                for hit in result['hits']:
                    print(f'    {hit}')
            else:
                print('  はみ出し: 無い')
    finally:
        shutil.rmtree(work, ignore_errors=True)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
