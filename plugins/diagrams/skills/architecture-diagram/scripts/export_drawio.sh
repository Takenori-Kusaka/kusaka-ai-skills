#!/bin/sh
# .drawio の各シートを、PNG か SVG に書き出す。Docker が要る。
usage() {
  cat <<'EOF'
使い方: sh export_drawio.sh [-f png|svg] [-o 出力のフォルダ] [-s 倍率] <ファイル.drawio> [シートの番号 ...]

  -f  書き出す形式(既定: png)
  -o  出力のフォルダ(既定: .drawio と同じフォルダ)
  -s  PNG の倍率(既定: 1.5)
  シートの番号を省くと、全シートを書き出す。番号は 1 から数える。
  出力の名前は <.drawio の名前>-<シートの番号>.<形式>。

環境変数:
  DRAWIO_IMAGE  draw.io を入れたコンテナのイメージ(既定: rlespinasse/drawio-desktop-headless:latest)

書き出しが空のファイルになったシートは、3 回まで試す。1 枚でも失敗すると、終了コードは 1。
EOF
}
format=png; outdir=""; scale=1.5
while getopts f:o:s:h opt; do
  case "$opt" in
    f) format="$OPTARG" ;;
    o) outdir="$OPTARG" ;;
    s) scale="$OPTARG" ;;
    h) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
done
shift $((OPTIND - 1))
[ $# -ge 1 ] || { usage >&2; exit 2; }
case "$format" in png|svg) ;; *) echo "形式は png か svg: $format" >&2; exit 2 ;; esac
file="$1"; shift
[ -f "$file" ] || { echo "ファイルが無い: $file" >&2; exit 2; }
srcdir=$(cd "$(dirname "$file")" && pwd)
base=$(basename "$file")
name=${base%.drawio}
[ -n "$outdir" ] || outdir="$srcdir"
mkdir -p "$outdir" || exit 2
outdir=$(cd "$outdir" && pwd)
image="${DRAWIO_IMAGE:-rlespinasse/drawio-desktop-headless:latest}"
count=$(grep -o '<diagram ' "$file" | wc -l)
pages="${*:-$(seq 1 "$count")}"
options="--theme light"
[ "$format" = png ] && options="$options --scale $scale"
commands=""
for page in $pages; do
  out="/out/$name-$page.$format"
  commands="$commands for i in 1 2 3; do rm -f $out; /opt/drawio-desktop/entrypoint.sh -x -f $format $options -p $page -o $out /src/$base >/dev/null 2>&1; [ -s $out ] && break; done; if [ -s $out ]; then echo ok $name-$page.$format; else echo FAIL $name-$page.$format; failed=1; fi;"
done
docker run --rm --shm-size=1g -v "$srcdir":/src:ro -v "$outdir":/out --entrypoint sh "$image" \
  -c "failed=0; $commands chown $(id -u):$(id -g) /out/$name-*.$format 2>/dev/null; exit \$failed"
