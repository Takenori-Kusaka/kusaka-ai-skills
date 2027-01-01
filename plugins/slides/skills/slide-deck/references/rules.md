# 規則の置き場 ― 索引

検査(`check.mjs`)が鳴ったとき、または「この書き方は決まっているか」を探すときに読む。規則の本文は、ここに写さない。どこにあるかだけを書く。

## 1. 置き場は 5 つ

上ほど、ぶつかったときに優先する。

| 置き場 | 持つもの | 変えるとき |
| --- | --- | --- |
| 利用する側のリポジトリの、スライドの決まりの文書(AGENTS.md や docs から指される) | コミット、公開、査読の記録など、その場所だけの決まり | 利用する側で |
| 題材の `AUTHORING.md`・`plain-terms.md`・`proposal-addons.md`(`slides/<題材>/`) | この題材だけの用語、言い換え、決めた言い回し、提案の文言 | 題材ごと。型は [topic-files.md](topic-files.md) |
| このスキルの `references/` | 書き方([authoring.md](authoring.md))、正本を引く資料の決まり([canon-rules.md](canon-rules.md))、点検([review.md](review.md)・[factcheck.md](factcheck.md)・[layout-qa.md](layout-qa.md))、検査([checks.md](checks.md)) | このリポジトリで |
| 表現と開示の型(`lint/policies/expressions.json`・`disclosure.json`。無ければ同梱の `scripts/policies/`) | 検査が照合する語の型(複数称・組織称、煽りの語、端末のパス、開示の文) | 利用する側に置けば、それが効く |
| kusaka-brand の `brand/*.md` と、トークンの写し `brand/dist/tokens.flat.json` | 見た目と語調の正本(色、書体、版面、型、密度の上限、語調、名乗り、開示) | kusaka-brand で。写しを直さない |

## 2. 検査の規則と、出どころ

検査のメッセージの末尾の「出どころ」は、この表の 2 列と同じものを短く書いたものである。鳴った規則の行を見て、「正本」の節を読み、「値の置き場」を直すか、原稿を直す。

| 規則 | 正本(なぜ、の本文) | 値・型の置き場(変えるならここ) |
| --- | --- | --- |
| SL0 組み立てられない・未作成の Part | [setup.md](setup.md) 3・4 節 | `deck.json` の `parts` |
| SL1 端末のパス | [authoring.md](authoring.md) 1 節「言葉」 | 型 `local_paths`(`expressions.json`) |
| SL2 複数称・組織称、煽りの語 | brand `02-typography.md` 6 節(一人称)、`03-voice-and-tone.md` 2.2(煽らない) | 型 `corporate_pronouns`・`hype`(`expressions.json`)。正本の語は `deck.json` の `canonTerms` |
| SL3 題とリードの字数 | brand `08-slides.md` 5.4(題を先に書く) | トークン `slide.density.titleChars`・`leadChars`、`deck.json` の `titleMax`・`leadMax` |
| SL4 根拠の行 | brand `08-slides.md` 6.6、[authoring.md](authoring.md) 3 節 | `deck.json` の `refs`・`refMax` |
| SL5 発表者ノート | [authoring.md](authoring.md) 3 節 | `deck.json` の `notesMin`・`notesMax` |
| SL6 斜体、純白・純黒、トークンに無い色 | brand `02-typography.md` 4 節、`08-slides.md` 4 節 | トークン `slide.color.*`・`color.*` |
| SL7 `meta.json` と原稿のずれ、元の文書の公開 | [setup.md](setup.md) 5 節 | `meta.mjs` が書く(手で書くのは `status`・`canon`・`license`・`docswell`) |
| SL8 人が触る場所の色の一覧 | brand `08-slides.md` 4.1・4.2、`09-calm.md`、[authoring.md](authoring.md) 4 節「色」 | ― (人が 1 行ずつ読む) |
| SL9 表紙と最終ページ | brand `08-slides.md` 5 節(型の表)、`06-identity.md` | `deck.json` の `author` |
| SL10 pptxgenjs を直接呼ぶ | [authoring.md](authoring.md) 4 節 | ― |
| SL11 生成AIの利用の開示 | brand `03-voice-and-tone.md` 4 節 | 型 `notice`(`disclosure.json`) |
| SL12 本文が参照で終わる | [authoring.md](authoring.md) 1 節 | `deck.json` の `reader.faceMin` |
| SL13 説明がノートにしか無い | [authoring.md](authoring.md) 1 節 | `deck.json` の `reader.proseMin`・`notesExplain` |
| SL14 記号・略号の初出 | [authoring.md](authoring.md) 1 節「言葉」、brand `04-writing-mechanics.md` 5 節 | `deck.json` の `reader.knownTerms`。言い換えは題材の `plain-terms.md` |
| SL15 密度 | brand `08-slides.md` 7 節、[authoring.md](authoring.md) 1 節「量」 | トークン `slide.density.*`、`deck.json` の `density` |
| SL16 型の偏り | brand `08-slides.md` 5.1・5.2・8 節、[authoring.md](authoring.md) 1 節「書く前に」 | トークン `slide.density.sameLayoutRunMax`・`sameLayoutShareMax`、`deck.json` の `density`。続く型の承知は `deck.json` の `accept` |
| SL17 点検の記録 | [review.md](review.md) 3 節 | `slides/<題材>/reviews/ledger.json`(`reviews.mjs` が書く。手で書くのは採否と理由) |

`qa.ps1` の検出(はみ出し、表の食い込み、重なり、入っていない書体)は [layout-qa.md](layout-qa.md)、配置の数値は [authoring.md](authoring.md) 5 節にある。

## 3. 機械で見ない規則

| 規則 | 置き場 |
| --- | --- |
| 行動を求める呼びかけ、文の中の太字の強調を書かない | [authoring.md](authoring.md) 1 節「言葉」、brand `02-typography.md` 4 節 |
| スライドの文は「である」か体言止め、ノートは「です・ます」 | [authoring.md](authoring.md) 1 節「言葉」 |
| 時点を書く(「最新」「現在」を単独で使わない) | [authoring.md](authoring.md) 1 節「言葉」、brand `03-voice-and-tone.md` 2.5 |
| 主役を題の型から選ぶ、題の数字だけの箱を足さない | [authoring.md](authoring.md) 1 節「主役の選び方」 |
| 辿れない出典、作る側のラベルを面に載せない | [authoring.md](authoring.md) 1 節「面に載せるもの、載せないもの」 |
| 測定の言い方(動詞は判定の語に合わせる、不利な結果を落とさない) | [authoring.md](authoring.md) 2 節、[factcheck.md](factcheck.md) |
| 規定の強さ・値の種類・条件・未確定を変えない | [authoring.md](authoring.md) 2 節、[factcheck.md](factcheck.md) |
| 正本に無いものを作らない、正本の語の扱い | [canon-rules.md](canon-rules.md) |
| 呼び方を揺らさない、Part をまたぐ主張は同じ文で | 題材の `plain-terms.md`([topic-files.md](topic-files.md)) |
| 提案を提案と書く | 題材の `proposal-addons.md`、[authoring.md](authoring.md) 2 節 |
| 題材だけの取り違えやすい点 | 題材の `AUTHORING.md` |

新しい規則を足すときは、まず上の表で同じものが無いかを探す。題材だけに効くものは題材の `AUTHORING.md` に、正本を引く資料に共通のものは [canon-rules.md](canon-rules.md) に、見た目と語調は kusaka-brand に置き、この索引に 1 行を足す。
