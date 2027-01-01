# 方針に、まだ合っていない所

`docs/design-policy.md` に合っていないと分かっている所を、隠さずに書く。直したら、ここから消す。

| 所 | 合っていない点 | 方針の節 |
| --- | --- | --- |
| `plugins/slides/skills/slide-deck/scripts/lib.mjs` | コードの列の書体(BIZ UDGothic)の名前を、道具の中に持つ。ブランドは代わりの書体を文書(`brand/08-slides.md`)にだけ書き、トークンに無い。トークンに入ったら、そこから読む | 7(値を写して持たない) |
| `plugins/slides/skills/slide-deck/scripts/policies/` | 表現の型(語調に関わる検査)を、同梱の既定として持つ。語調の正本は kusaka-brand である | 7 |
| `plugins/slides/skills/slide-deck/scripts/` | npm のパッケージ(pptxgenjs など)に依存する。版面の検査と書き出しは、PowerPoint の入った Windows が要る。`.ps1` は `--help` を持たない | 2(標準の道具だけ、`--help`) |
| `plugins/diagrams/skills/architecture-diagram` | Google Cloud の製品は、draw.io に入っている古い意匠の図形で描く。現在の意匠のアイコンは、配り直す条件を公式の頁で確かめられなかったので、同梱していない。使う人が、自分で用意して渡す | — |
| `plugins/diagrams/skills/architecture-diagram` | kusaka-brand の図の作法は、構成図を別の道具で作ると定めている。構成図を draw.io に寄せ、公式のアイコンを使う、という決定は、kusaka-brand の側にまだ反映されていない | 7 |
| `plugins/diagrams/skills/architecture-diagram/scripts/build_drawio.py` | 線の親を、いつも最上位(`parent="1"`)にする。公式の XML の手引きは、両端を含む、いちばん内側の枠を親にする、と書く。枠の中だけを結ぶ線は、枠を動かしても付いてこない | —(公式の手引きとの違い。`references/drawio-official.md`) |
| `plugins/delivery/skills/pre-ship-check/scripts/skill_calls.py` | 元と別の題材の記録では、SKILL.md を開いた記録だけが出た。道具の呼び出しとスラッシュコマンドを数える処理は、元の仕事の記録でだけ動かした | 1 の 3 |
| `plugins/delivery/skills/retrospective-facts/references/day-one.md` | 初日に置く記録の仕組みは、振り返りで引けなかった事実から作った案で、初日に置いて試していない | 3(使われなかったもの) |
| `plugins/delivery/skills/html-report/scripts/shoot_pages.py` | 画像を切る処理が Pillow に依る。依存はスクリプトの先頭に書き、`uv run` で入れる形にした。撮影とはみ出しの検査は、標準の道具とブラウザで動く | 2(標準の道具だけ) |
| `plugins/delivery/skills/html-report/scripts/shoot_pages.py` | 動かしたのは、WSL から Windows の Chrome を呼ぶ形だけ。Linux の Chromium、macOS、Edge では動かしていない | 1 の 3 |
| `plugins/delivery/skills/html-report` | 見た目は kusaka-brand のスタイルシートを読む、と書いたが、kusaka-brand が HTML 用の CSS を出すかを確かめていない。例は、見た目の CSS なしで動かした | 7 |
| html-report、before-after-eval | スキルとしての呼び出しの記録は無い。効いた事実を根拠に、持ち主が作ると決めた | 3(使われなかったもの) |
| `plugins/delivery/skills/before-after-eval` | 別の題材で動かしたのは、関数を直接呼ぶ測定と DB の実行計画と SQL の本数まで。HTTP の負荷(到着率一定、同時の上限)と、検査の前後(`references/method.md` の 3、5、6 節)は、別の題材でたどっていない | 1 の 3 |
| cold-read、understanding-gaps、comparison-doc、pre-ship-check、session-cost、retrospective-facts | 振り返りの学びから足した手順と観点(用語と分量の観点、打ち切りの示し方、拾う元 5〜7、設定の表と費用の積み方、選び方と別の読み手、見積もりと対照、問いの入力)は、足した形で、新しい仕事に使っていない。understanding-gaps だけは、架空の題材で手順を 1 回たどった | 1 の 3 |
| `plugins/orchestration` | 移行の全体と、課題を任せる手順の全体を、仕事でも別の題材でも通していない。1 回ずつ確かめたのは、起動、再開、打ち切り、禁止の規則だけ。持ち主が作ると決めた | 1 の 3、3(使われなかったもの) |
| `plugins/orchestration` | Kiro CLI という特定の製品の名前とコマンドを、手順に書く。メンバーの CLI が題材ではなく前提なので、`compatibility` と使わない場面に書いた。Windows の Git Bash 以外では動かしていない | 2(題材は抽象に)、1 の 3 |
| `plugins/orchestration` | Kiro の文書と規約の記述は 2026-12-03 の時点で、スキルにするときに開き直したのは、コマンドの囲いと、導入の頁だけ | — |
| `docs/design-policy.md` の 4 節 | 使った記録の置き場(`docs/usage.md`)を定めたが、まだ 1 行も無い。効果の測り方を書いたが、測っていない | 4 |
| `docs/design-policy.md` | 2 節の数と 4 節の語は、持ち主の定義を AI が数と語に直したもので、持ち主が本文を確かめていない | 1 |
| 全部のスキル | 「経験 1 件」か「経験 複数」で、あり・なしを比べたものは無い(slide-deck の文の組みの 3 つの値だけは、入れる前と後を比べた。いまの版での測り直しはしていない。主役の選び方は、スキルの外で文だけを比べた) | 4 |
| `docs/design-policy.md` の 4 節 | 「経験 1 件」が、道具が別の題材で動いたこと(動作の確認)と、効いたこと(効果の根拠)を、分けて表せない | 4 |
| `plugins/slides/skills/slide-deck/scripts/check.mjs` の SL16・SL9 | 検査を緩める向きの 2 つは、持ち主が 2026-12-17 に選んだ。問 1(SL16 の「同じ型が続く」を、理由つきで承知できるようにするか)の回答は「承知できるようにする (Recommended)」。問 2(社内向けの資料で SL9 の最終ページの検査を外すか)の回答は「外さず書き方を案内 (Recommended)」。実装はこの回答のとおり(SL16 は Part と理由つきで承知でき、件数と理由を毎回出す。SL9 は外さず、社内向けでも最終ページで終える書き方を `references/setup.md` に書いた)。人による本文の確認は、まだ | — |
