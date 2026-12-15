# draw.io を AI やプログラムから描く、公式の手段の要点

draw.io の開発元が公開している、AI やプログラムから図を作る手段と手引きの所在を、要点だけ書く。手引きの本文は写さない。使うときは、下の URL を開いて、いまの版を読む。

確かめ方: 2026-12-16 に、下の頁を取得して、文面を読む道具に通した。頁の原文を、人の目で読んでいない。「確かめられなかった」と書いたものは、以前の調べで書かれていて、この日の頁に記述が見つからなかったものである。

## 1. 公式の手段

入口: <https://www.drawio.com/docs/manual/generate/drawio-mcp-server/>。ソースと README: <https://github.com/jgraph/drawio-mcp>(ライセンス: Apache-2.0)。

| 手段 | 要点 | 外へ送るもの |
| --- | --- | --- |
| Claude Code などのプラグイン(`drawio` スキル) | `/plugin marketplace add jgraph/drawio-mcp` の後に `/plugin install drawio@drawio`。プロジェクトに `.drawio` を書き、PNG、SVG、PDF に書き出す。MCP の設定は要らない | 書き出しは、手元に入れた draw.io Desktop の CLI で行う。CLI が無ければ、`.drawio` を残し、何も送らない(README)。図形の検索は下の行 |
| MCP の Tool Server | `npx @drawio/mcp` で動かす(Node.js が要る)。図を、ブラウザの draw.io の編集の画面で開く | 図形の検索(`search_shapes`)は、`DRAWIO_ICON_SERVICE_URL=off` にしない限り、検索の語を `icons.diagrams.net` に送る(README) |
| 開発元が置く MCP App Server | `https://mcp.draw.io/mcp` につなぐ。会話の画面に図を出す | 図が開発元のサーバーへ送られる。頁は、図を保存しないと書き、扱いはプライバシーの方針の頁を指す |
| 自分で動かす MCP App Server | Docker、Node.js などで動かし、図を自分のネットワークに留める | README は、Docker の口を `127.0.0.1` に限って公開するよう勧める |

以前の調べに、図形の検索が `jsdelivr` とも通信する、という記述があった。この日の README には無く、確かめられなかった。

このスキルは、上のどれも使わない。定義の JSON から `.drawio` を Python で組み立て、手元のコンテナの CLI で書き出す。外と通信しないためである。流れ(ファイルを書く、書き出す、画像を見て直す)は、公式のプラグインと同じである。

## 2. 公式の手引き

入口: <https://www.drawio.com/docs/reference/diagram-generation/>

| 手引き | 所在 | 中身 |
| --- | --- | --- |
| XML の生成の手引き(正本) | <https://github.com/jgraph/drawio-mcp/blob/main/shared/xml-reference.md> | 線の経路、枠、層、タグ。公式の MCP の全部の指示が使う、と入口の頁が書く |
| スタイルの手引き | <https://www.drawio.com/docs/reference/diagram-generation/style-reference/> | ファイルの形、スタイルの項目、図形、例 |
| スキーマ | <https://www.drawio.com/mxfile.xsd> | XML の形の検査 |
| 要約 | <https://github.com/jgraph/drawio-mcp/blob/main/shared/xml-essentials.md> | 升目に並べる配置、枠の題の高さの要約。正本より短い |
| 図形の索引 | jgraph/drawio-mcp の `shape-search/search-index.json` | 図形の名前とスタイル。README が、draw.io の版が出るたびと毎日、作り直すと書く |

## 3. 手引きの規則で、生成の側に入れるもの

`xml-reference.md` で、この日に確かめたもの:

- XML のコメントを入れない
- 線(エッジ)の `mxCell` は、子に `<mxGeometry relative="1" as="geometry" />` を必ず持つ
- 線の親は、両端を含む、いちばん内側の枠にする。そういう枠が無ければ `parent="1"`
- 自分で作る枠は、スタイルに `container=1;pointerEvents=0;` を足す。中の部品は `parent` に枠の id を書き、座標は枠からの相対にする
- 枠の題の高さは、スタイルの `startSize` で取る(入れ子の枠の例は 24)
- ラベルに HTML を含むときは、スタイルに `html=1` を入れる(要約の `xml-essentials.md` は、全部のスタイルに入れる、と書く)
- 業界ごとのアイコンは、図形の検索で引き、返ってきたスタイルをそのまま使う。図形の名前を推測しない

以前の調べにあり、この日に確かめられなかったもの: XML を圧縮せずに書く、枠の題のために上を約 40px 空ける。

## 4. 書き出しで詰まる点

draw.io Desktop 32.8.0 を入れたコンテナ(`rlespinasse/drawio-desktop-headless`)で、以前に実験した結果である。いまの版では、確かめていない。

| 詰まる点 | 扱い |
| --- | --- |
| ページの指定 `-p` は 1 から数える(0 は失敗する) | `scripts/export_drawio.sh` が 1 から渡す |
| アイコンの多い図で `Renderer process crashed` になる | `docker run --shm-size=1g` で通る。`scripts/export_drawio.sh` が付ける |
| SVG を埋め込むときに `;base64` を書くと、絵が出ない(`;` がスタイルの区切り) | `image=data:image/svg+xml,<base64>` と書く(`references/icons.md`) |
| 自動の経路 `--layout libavoid` が使えない。内蔵の直角の経路は、部品を避けない | 部品を行と列にそろえ、線の通る空きを作る(定義の `col`、`row`) |
| ラベルが、折り返しなしだと横に伸び、`whiteSpace=wrap` だけだとアイコンの幅で折れる | `whiteSpace=wrap;labelWidth=<幅>;` を付ける(`scripts/build_drawio.py`) |
| 改行 | `html=1` のときは `<br>`、そうでなければ `&#xa;` |
| 線の上の文字が線と重なる | `labelBackgroundColor=default;` |
| 日本語の字形と幅が、環境で変わる | 書き出したコンテナの字体で見て確かめる。別の環境で開いた図の見え方は、確かめ直す |
| 書き出した画像から、図を開き直したい | `-e` を付けて `<名前>.drawio.png` にすると、図の XML が画像に入り、draw.io で開き直せる |

## 5. 提供元のアイコンのライブラリの注意

draw.io の図形のライブラリについて、以前の調べで分かった注意である。ライブラリの版で変わるので、使う前に図形の索引か、draw.io の「スタイルの編集」で確かめる。

- AWS: 現行の図形は `mxgraph.aws4`。サービスのアイコンは `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.<名前>`。名前が製品の名前と 1 対 1 でないものがある(例: 監視のサービスが `_2` の付いた名前)。グループの枠(クラウド、地域、ネットワーク、ゾーン)は、draw.io のサイドバーの定義から取れるが、枠の一部は `container=1` を持たないので足す
- Google Cloud: draw.io に、意匠の違うライブラリが複数ある。1 枚の図では、1 つの意匠にそろえる。新しい意匠のライブラリには、入っていない製品がある(`references/icons.md`)
- どの提供元でも、図形が無い製品に、似た製品の図形を当てない(`references/conventions.md`)
