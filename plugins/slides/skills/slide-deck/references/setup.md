# 準備 ― 依存、置き場、設定、コマンド

手順 1 で読む。道具が何を前提にしているかを、ここにまとめる。

## 1. 依存

| もの | 使う道具 | 入れ方 |
| --- | --- | --- |
| Node.js 20 以上 | `.mjs` の全部 | ― |
| `pptxgenjs`、`jszip` | `build.mjs`(組み立て、テーマの書き込み)、`text.mjs --pptx` | 利用する側のリポジトリで `npm i -D pptxgenjs jszip react react-dom react-icons sharp` |
| `react`、`react-dom`、`react-icons`、`sharp` | `build.mjs`(アイコンを画像にする)、`pick.mjs`・`sheet.mjs`(画像を縮める) | 同上 |
| PowerShell と PowerPoint(Windows) | `qa.ps1`、`export.ps1`(PowerPoint の COM を使う) | PowerPoint の入った Windows でだけ動く |
| kusaka-brand のトークンの写し | `.mjs` の全部(色、文字の大きさ、密度の上限を読む) | 2 節 |
| 書体 | PowerPoint が、書き出す機械に入っている書体で組む | 既定の書体は、ブランドのトークン `font.family.heading` の先頭。コードの列だけ Consolas(Windows に入っている等幅の書体。ブランドが定める代わりの書体 BIZ UDGothic は、1600×900 の画像で下線 `_` が見えなくなり、コードを写せなくなるので使わない)。入っていない書体は `qa.ps1` が `FONT not installed` と報告する |

- `check.mjs`、`text.mjs`、`meta.mjs` は、アイコンを描かない。ただし `pptxgenjs` は要る
- npm のパッケージは、**スライドを置くリポジトリの `node_modules`** から読む。道具の置き場(写し、プラグイン)には依らない
- LibreOffice は使わない。PowerPoint が無い環境では、組み立てと原稿の検査までが動く

## 2. ブランドのトークンの写し

見た目の定義(色、書体、版面、密度)の正本は kusaka-brand である。このスキルは、値を持たない。道具は、利用する側のリポジトリにある写しから読む。

- 読むファイル: `brand/dist/tokens.flat.json`。環境変数 `SLIDES_TOKENS` で、ルートからの相対のパスを変えられる
- 読むトークン: `slide.color.*`、`slide.fontSize.*`、`slide.density.*`、`slide.text.*`、`color.*`。`slide.*` を含まない版の写しでは、組み立てが止まる。`slide.text.*` だけが無い版(0.2.0 以前)では、文の組み(行間、項目の間、文の大きさの下限)を入れない。箱の中の余白とページ番号の高さは、写しの版によらず変わる
- 版面・型・部品・密度の規則の文書は、kusaka-brand の `brand/08-slides.md` と `brand/09-calm.md` である。写しには含まれないので、kusaka-brand で読む
- 写しの版は、利用する側の `brand/manifest.json` で確かめる。写しを、利用する側で直さない

## 3. 置き場と、場所の設定

道具は、「スライドを置くリポジトリのルート」を基準に動く。ルートは次の順で決まる。

1. 引数 `--root=<dir>`(`.ps1` は `-Root <dir>`)
2. 環境変数 `SLIDES_ROOT`
3. コマンドを実行した場所

| もの | 場所(ルートからの相対) | コミット |
| --- | --- | --- |
| 題材の設定、原稿 | `slides/<題材>/deck.json`、`slides/<題材>/deck/pNN.mjs` | する |
| メタ情報 | `slides/<題材>/meta.json`(`meta.mjs` が書く) | する |
| 題材の共通ファイル、点検の出力と記録 | `slides/<題材>/*.md`、`slides/<題材>/reviews/`(採否の記録は `reviews/ledger.json`) | する(端末のパスを書かない) |
| 記事などに貼る数枚の画像 | `images/slides/<題材>/sNNN.png`、`picked.json`(`pick.mjs` が書く) | する |
| pptx、PDF、全枚の画像、書き出した文 | `.tmp/slides/<題材>/` | **しない**(`.gitignore` に `.tmp/` を入れる) |
| 表現と開示の型(任意) | `lint/policies/expressions.json`、`lint/policies/disclosure.json` | 利用する側にあれば、それを使う。無ければ、同梱の `scripts/policies/` を使う |

出力物をコミットしないのは、原稿から作り直せるものを二重に持つと、どちらが新しいか分からなくなるためである。代わりに `meta.json` が、どの原稿から、何枚の、どの版の文書に基づくスライドを書き出したかを記録する。

## 4. `deck.json`(題材の設定)

| キー | 意味 |
| --- | --- |
| `title`・`subtitle`・`subject` | 表紙の題と副題、pptx のプロパティ。副題を改行するときは、行の配列で書く(`["1 行目", "2 行目"]`)。JSON の文字列に改行は入らない。副題は、ここにだけ書き、`L.cover` に渡さない |
| `author` | 名乗り。社内向けの資料も、最終ページ(`L.closing`)で終える。名乗りの行を部署と担当にし、`links` を空(`[]`)にし、最終ページの `title` と `lines` に、求める判断を書く。`{ "line": "表紙と最終ページの名乗りの行", "name": "pptx の作成者", "links": [{ "label": "GitHub", "url": "…" }] }`。`line` が無いと、表紙と最終ページの組み立てと SL9 の検査が止まる。`links` は最終ページの既定のリンク(3 つまで) |
| `footer` | 内容のスライドの左下の 1 行。元の文書の版と時点は、値を書かず `{canon.version}`・`{canon.confirmedAt}` のように `meta.json` の `canon` の欄を指す(5 節) |
| `refs` | 根拠の行のラベル。`[{ "key": "std", "label": "標準本文" }]`。根拠の種類を 1〜3 個決める。無いキーを原稿に書くと、組み立てが止まる |
| `stages` | 全体の中の位置を示すチップ。配列で定義したときだけ出る |
| `titleMax`・`leadMax`・`notesMin`・`notesMax`・`refMax` | 題・リード・発表者ノート・根拠の行の字数の閾値の上書き |
| `fonts` | 書体の上書き(`head`・`body`・`mono`) |
| `parts` | Part の順。無ければ `deck/p*.mjs` の名前の順。項目は `"p03"` か `{ "file": "p03", "part": "plan" }`。`part`(英小文字・数字・ハイフンの id)を持つ項目は、この順に番号を受け取り、Part の中で `L.no()`(自分の番号)・`L.no('plan')`(ほかの Part の番号)で読む。書いてあってファイルの無い Part は、未作成として飛ばし、警告する(`ready` 以降はエラー) |
| `partStart` | 最初の番号。既定は 1(Part 0 から始めるなら 0) |
| `signature` | 等幅の署名の行。無ければ出ない |
| `coverFigure` | 表紙と最終ページの図。`{ "steps": [{ "t": "名前", "kind": "human" か "machine" } を 4 つ], "gates": 0〜3 }`。無ければ図を描かない |
| `reader` | SL12〜SL14 の閾値の上書き。`{ "faceMin", "proseMin", "notesExplain", "knownTerms": [説明の要らない略語] }` |
| `density` | SL15・SL16 の上限の上書き(`slide.density.*` のキーの名前で) |
| `text` | 文の組みの上書き(`slide.text.*` のキーの名前で。`null` にすると、その値を入れない)。会議室で映す資料は `{ "sentenceMin": 18 }`。0.3.0 より前の写しで作った原稿は、組み直すと文が箱からあふれることがある。先に `{ "lineMultiple": null, "itemGap": null, "sentenceMin": null }` を書いてから、写しを新しくする(文は前と同じに組まれる)。外すときは、1 題材ずつ `qa.ps1` を流す |
| `canonTerms` | 正本の語のうち、煽りの語の型に当たるもの(`["絶対に省かない"]`)。面の文の、この句の中の当たりは SL2 で指摘せず、件数を出す。句で書き、語だけを書かない |
| `accept` | SL16 の「同じ型が続く」を、Part と理由つきで承知する(`references/checks.md`) |

## 5. `meta.json`

`node <scripts>/meta.mjs <題材>` が書く。手で書くのは、次の 4 つの欄だけである(`--set <欄>=<値>` で入れる)。

| 欄 | 書くこと |
| --- | --- |
| `status` | `draft`(執筆中)→ `ready`(点検と照合を終えた)→ `published`(公開した)。`ready` 以降は、検査の一部が警告からエラーに変わる |
| `canon` | 元の文書の名前(`name`)、リポジトリ、パス、公開先の URL(`url`)、コミット(`commit`)、版(`version`)、確認日(`confirmedAt`) |
| `license` | 元の文書のライセンス、出典の表示、改変の内容 |
| `docswell` | 公開した URL と ID、公開日、差し替えの日。URL は Docswell の形だけを受け付ける。`published` には URL が要る |

### 元の文書の版と時点は、`canon` にだけ書く

表紙・フッター・最終ページに出す元の文書の名前・版・時点は、`meta.json` の `canon` にだけ書く。`deck.json` の文字列は `{canon.<欄>}`、Part は `L.fill('{canon.version}・{canon.confirmedAt} 時点')` で読む。元の文書が変わったら、`meta.mjs <題材> --set canon.commit=<コミット>` と `--set canon.confirmedAt=<日付>` だけを実行し、組み立て直す。

- 原稿のハッシュ(`source.sha256`)は、`canon` も含めて数える。`canon` は、スライドに出る値だからである
- 空の欄を指すと、スライドに「〔canon.<欄> 未記入〕」と出て、SL7 が警告する(`ready` 以降はエラー)
- `canon.version` には、読み手が版を特定できる値(版の番号、タグ、日付)を書く。作業の状態(書きかけ、発行前)を書く欄ではない。この欄は表紙やフッターに出るので、書いた値は、公開された資料の事実として読まれる

### スライドは、元の文書より先に公開しない

スライドは、元の文書への別の入口である。元の文書が公開されていないうちに公開すると、表紙と根拠の行が、読み手の開けない文書を指す。

- `status` を `published` にするには、`canon.url`(元の文書が公開されている場所)が要る(SL7)
- `canon.path` が利用する側のリポジトリのファイルで、その front matter が未公開(`published: false`・`private: true`・`draft: true`)なら、`published` はエラーになる
- 元の文書とスライドを同じ日に出すときは、元の文書を先に公開し、その URL を `canon.url` に書いてから、スライドを公開する
- 元の文書を公開しないと決めた資料は、表紙と根拠の行を、読み手が開ける場所(公開のリポジトリのパスなど)に書き直し、その URL を `canon.url` に書く

## 6. コマンド

```bash
node <scripts>/run.mjs <題材> [--qa] [--strict]          # build → meta → qa(--qa のときだけ)→ check を、この順に 1 回で流す
node <scripts>/build.mjs <題材> [--part pNN] [--check]   # pptx と slidemap.txt を .tmp/slides/<題材>/ に書く
node <scripts>/check.mjs [<題材>…] [--human] [--strict]  # 原稿の検査(references/checks.md)
node <scripts>/text.mjs <題材> [--pptx <path>]            # スライドごとの文を deck_text.md に書く(照合の入力)
node <scripts>/meta.mjs <題材> [--check | --exported | --set <欄>=<値>]
node <scripts>/pick.mjs <題材> <番号>…                    # 書き出した画像から数枚を images/slides/<題材>/ に写す
node <scripts>/sheet.mjs <題材> [--from qa|export]        # 全枚の縮小一覧 sheet.png と、題を添えた sheet.html を書く(sharp)
node <scripts>/replace.mjs <file> --edits <edits.json> [--dry-run]   # 原稿の文を、一意な一致と構文を確かめてから置き換える
powershell -ExecutionPolicy Bypass -File <scripts>/qa.ps1 -Topic <題材> [-Part pNN]   # 画像(1600×900。名前は sNNN_<Part>-<順>.png)と overflow.txt
powershell -ExecutionPolicy Bypass -File <scripts>/export.ps1 -Topic <題材>           # PDF と画像(2560×1440)
```

- どの `.mjs` も `--help` を持つ
- 原稿を直したら `run.mjs` を流す。`build`・`meta`・`check` を手で並べると、`meta` の書き直しを忘れて SL7 が鳴る。`--qa` は PowerPoint を開くので、ほかに PowerPoint を使う道具を動かしていないときだけ付ける
- 原稿(Part のコード、`deck.json`、題材の `.md`)の文を機械で置き換えるときは、`replace.mjs` を使う。`edits.json` に `[{ "old": "前の文", "new": "後の文" }]` を UTF-8 で書く。各 `old` がちょうど 1 回出ること、置き換えた後に `.mjs` が `node --check`、`.json` が `JSON.parse` を通ることを確かめてから書き、満たさなければ何も書かない。読み書きは UTF-8 に固定し、改行と BOM を保つ。自作の置き換え(エスケープの `\n` が本物の改行になる、端末の文字コードで書き込む)は、原稿を壊す
- 道具の試験は `node --test <scripts>/tests/` で動く。組み立てた .pptx を読む 4 件は、pptxgenjs とトークンの写しのあるフォルダを `SLIDES_ROOT` に渡したときだけ動く
- `lib.mjs`(ヘルパー)、`deck.mjs`(題材の読み込み)、`theme.mjs`(テーマの書き込み)、`support.mjs`(報告と型の読み込み)は、ほかの道具が読む部品で、直接は実行しない
- `.ps1` には、Windows の形の絶対パスが要る。WSL の中の場所(`\\wsl.localhost\…`)にある pptx は、PowerPoint が開けない。Windows のドライブに置いて実行する
- pptx を PowerPoint で開いたまま `build.mjs`(`run.mjs`)を実行すると、書けないファイルの名前と「閉じてから、もう一度実行」を出して止まる。PDF を開いたまま `export.ps1` を実行したときも同じ
- **PowerPoint を使う道具は、同時に 1 つだけ動かす。** 道具は終わりに PowerPoint を終了させるので、開いている PowerPoint があれば、先に保存して閉じる

## 7. 例で確かめる

`assets/example/slides/library-reminder/` に、5 枚の例がある(題材は架空)。空のフォルダで、次を実行する。

```bash
mkdir -p slides brand/dist && cp -r <スキルの場所>/assets/example/slides/library-reminder slides/
cp <kusaka-brand の写し>/dist/tokens.flat.json brand/dist/
npm init -y && npm i -D pptxgenjs jszip react react-dom react-icons sharp
node <scripts>/build.mjs library-reminder --check   # slides 5, content 2, without refs 0, without notes 0, long titles 0
node <scripts>/meta.mjs library-reminder
node <scripts>/check.mjs library-reminder           # errors 0, warnings 0
```

## 8. 出どころ

道具と文書は、同じ持ち主のリポジトリ publishing-hub の `scripts/slides/` と `docs/slides*.md` から移した。元のライセンスは、文書が CC BY 4.0、`scripts/` のコードは MIT としての再利用を認めている。
