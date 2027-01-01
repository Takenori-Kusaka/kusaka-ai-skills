# Kiro CLI の起動、再開、不調の扱い

Kiro CLI 3.8.1 を、Windows 11 の Git Bash から動かしたときのコマンドである。印は、【公式】が Kiro の公式の文書(2026-12-03 に確認)、【実機】が 1 回確かめたもの、【未検証】が確かめていないもの。版が違えば、`kiro-cli chat --help` で確かめ直す。

Claude Code の Bash は、呼び出しをまたいでシェルの変数を持ち越さない。どの例も、`cd` と `D=` から始まる 1 つのコマンドとして実行する。`myrepo-dev-member` は、自分のメンバーの定義の名前に置き換える。

## 起動の前(毎回)

```bash
cd <ワークツリー> && D=.delegation/<課題の ID> && \
{ kiro-cli agent list 2>&1 | grep -qE '(^|[* ])myrepo-dev-member[[:space:]]' && echo "agent=ok" || echo "agent=missing"; } ; \
git rev-parse HEAD ; git status --short | head ; \
kiro-cli chat --list-sessions -f json > "$D/sessions-before.json"
```

- `agent list` は、一覧を標準エラーに出す【実機】。`2>&1` を外すと、定義があっても `agent=missing` になる
- `agent=missing` なら起動しない。見つからないまま起動すると、禁止の規則が無い既定のエージェントが、先にツールを呼ぶことがある【公式】
- `git status` に前の作業の変更が残っていたら、起動の前に片づけ方を決める

## 起動

```bash
cd <ワークツリー> && D=.delegation/<課題の ID> && \
timeout 1800 kiro-cli chat --v3 --no-interactive --agent myrepo-dev-member --trust-all-tools \
  "$D/brief.md を読み、依頼を実行してください。終わったら $D/report.md に報告を書いてください。" \
  > "$D/run-1.log" 2>&1; echo "exit=$?"
```

計画だけを頼むときは、指示を次に変え、ログを `run-0.log` にする。

```text
計画だけを頼みます。$D/brief.md を読み、理解した内容・進め方・不明点を $D/plan.md に書いて止まってください。実装はしないでください。
```

- `--v3` を必ず付ける。付けないと、ほかのオプションの有無で、動く仕組みが黙って変わる【公式】
- `--trust-all-tools` を使うか、`--trust-tools=<名前,…>` に絞るかは、体制を入れたときの人の決定に従う
- 秘密の環境変数は外して起動する(例: `timeout 1800 env -u GH_TOKEN -u AWS_SECRET_ACCESS_KEY kiro-cli chat …`)
- 指示を `/` で始めない。Git Bash が、パスに書き換える【実機】
- 上限の時間は、依頼書の値にする。Claude Code の Bash は前景で最長 10 分【公式】なので、長い作業はバックグラウンドで動かし、終了の通知を待つ
- macOS には `timeout` が標準で無い。代わりの用意が要る【未検証】

ログは全文を読まない。読むのは、終了コード、`report.md`、`tail -n 30`、次の検索の結果だけにする。

```bash
grep -inE "denied|status: Failed|error|warn" <ログ> | head -30
```

信頼していない操作は `[denied]`、定義の `deny` で止まった操作は `[tool] status: Failed` と出る【実機】。どちらも、実行は止まらずに続く。終了コード 0 でも、成果が出ていないことがある。

## 会話の ID

```bash
cd <ワークツリー> && D=.delegation/<課題の ID> && \
kiro-cli chat --list-sessions -f json > "$D/sessions-after.json" ; \
diff "$D/sessions-before.json" "$D/sessions-after.json" | grep -oE 'sess_[A-Za-z0-9_-]+' | sort | uniq -u
```

一覧には、その作業ディレクトリの会話だけが並ぶ【実機】。前後で増えた 1 件が、今回の会話である。1 件に決まらなければ、`--resume`(その場所の最新)で代用せず、台帳を正本にして新しい会話でやり直し、その旨を台帳に書く。

## 差し戻し(同じ会話の再開)

```bash
cd <ワークツリー> && D=.delegation/<課題の ID> && cp "$D/report.md" "$D/report-1.md" && \
timeout 1800 kiro-cli chat --v3 --no-interactive --resume-id <会話 ID> --trust-all-tools \
  "$D/ledger.md の 1 回目の『残った指摘』を直してください。直した箇所以外は変えないでください。終わったら $D/report.md を書き直してください。" \
  > "$D/run-2.log" 2>&1; echo "exit=$?"
```

- 起動したときと同じワークツリーで実行する。`--agent` を付けなくても、元のエージェントとモデルが保たれる【公式】【実機】。`--agent` との併用は【未検証】
- 長い会話で経緯が保たれるかは【未検証】。だから、台帳を正本にする

## 不調の扱い

| 種類 | 見分け方 | すること |
| --- | --- | --- |
| 環境の不調 | 終了コードが 0 以外、`[denied]`、認証・権限・ネットワークのエラー、打ち切り | ログの末尾から、原因を 1 つに絞る。コマンドか定義の誤りなら直し、同じ依頼を新しい会話で実行し直す(ログは `run-<N>b.log`)。依頼の回数には数えない |
| 作業の不調 | 成果物が的外れ、質が足りない | 差し戻す |

終了コード【公式】: 1 は失敗(認証、引数など)、3 は `--require-mcp-startup` を付けて MCP が起動しない、4 はエージェントかモードが使えない。`timeout` の打ち切りは 124【実機】。

- 終了コード 4 と打ち切りは、先に `git status` を見る。変更があれば、人に報告する
- ログイン切れ、クレジット切れ、プランは、人に頼む
- 起きたことと、したことを、台帳に 1 行書く
