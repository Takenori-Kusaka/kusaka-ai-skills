# 方針に、まだ合っていない所

`docs/design-policy.md` に合っていないと分かっている所を、隠さずに書く。直したら、ここから消す。

| 所 | 合っていない点 | 方針の節 |
| --- | --- | --- |
| `plugins/slides/skills/slide-deck/scripts/lib.mjs` | 版面の数値、既定の書体の名前、名乗りの行、既定のリンク、pptx の作成者を、道具の中に持つ。挙動を変えないために、移す前の実装のまま置いた。値は、kusaka-brand のトークンか、題材の設定から読む形に直す | 7(値を写して持たない) |
| `plugins/slides/skills/slide-deck/scripts/policies/` | 表現の型(語調に関わる検査)を、同梱の既定として持つ。語調の正本は kusaka-brand である | 7 |
| `plugins/slides/skills/slide-deck/scripts/` | npm のパッケージ(pptxgenjs など)に依存する。版面の検査と書き出しは、PowerPoint の入った Windows が要る。`.ps1` は `--help` を持たない | 2(標準の道具だけ、`--help`) |
| `plugins/slides/skills/slide-deck` | スキルが指す、スライドの版面の規則と `slide.*` のトークンは、kusaka-brand のまだ取り込まれていない変更にある。取り込みのときに名前が変わったら、このスキルを直す | 7 |
| `plugins/diagrams/skills/architecture-diagram` | Google Cloud の製品は、draw.io に入っている古い意匠の図形で描く。現在の意匠のアイコンは、配り直す条件を公式の頁で確かめられなかったので、同梱していない。使う人が、自分で用意して渡す | — |
| `plugins/diagrams/skills/architecture-diagram` | kusaka-brand の図の作法は、構成図を別の道具で作ると定めている。構成図を draw.io に寄せ、公式のアイコンを使う、という決定は、kusaka-brand の側にまだ反映されていない | 7 |
| `plugins/review/skills/understanding-gaps` | 元と別の題材で、実際には動かしていない(手順を、頭の中でたどっただけ) | 1 の 3(別の題材で 1 回動かす) |
| 全部のスキル | 「経験 1 件」か「経験 複数」で、あり・なしを比べたものは無い | 4 |
| `docs/design-policy.md` の 4 節 | 「経験 1 件」が、道具が別の題材で動いたこと(動作の確認)と、効いたこと(効果の根拠)を、分けて表せない | 4 |
