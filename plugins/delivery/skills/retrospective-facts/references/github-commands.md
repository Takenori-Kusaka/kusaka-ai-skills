# GitHub から事実を集めるコマンド

`scripts/git_facts.py` が出さない事実(変更の依頼、課題、検査の実行)を、`gh` で集めるときのコマンドを定める。どれも、読むだけのコマンドである。`<owner>/<repo>` と、ブランチの名前は、置き換える。

出力は、JSON のファイルに保存して、そのファイルを集計する。同じ問い合わせを繰り返さずに済む。保存先は、リポジトリの外にする。

## 時間の流れ

```sh
gh pr list --state all -L 300 --json number,title,headRefName,createdAt,mergedAt,closedAt,additions,deletions,changedFiles,body > prs.json
gh issue list --state all -L 300 --json number,title,labels,createdAt,closedAt,body > issues.json
```

表にするもの: 日ごとの、作成・取り込み・クローズの数。段階(か、機能)ごとの、最初と最後の取り込みの時刻。変更の依頼の全件(番号、題、ブランチ、作成、取り込み、追加と削除の行数)。

## 手戻りの連なり

```sh
gh api repos/<owner>/<repo>/issues/comments --paginate > comments.json
gh api repos/<owner>/<repo>/pulls/comments --paginate > review-comments.json
git log --format='%h %ad %s' --date=iso -- <同じ対象のファイル>
```

表にするもの: 同じ対象(同じファイルか、同じ機能)を直し直した変更の依頼の連なり(順に並べ、題と行数を書く)。本文やコメントに、決めた語(例: 指摘、差し戻し、誤り、やり直し)がある変更の依頼と課題(原文を引用する)。

## 役割ごとの検出

`gh` では直接は取れない。変更の依頼の本文と、レビューの記録のファイルから、役割(テスト、品質の確認、人のレビュー)ごとに、見つけたものの題を拾う。拾った行に、出どころ(番号か、ファイル)を書く。

## 検査の実行

```sh
gh run list -L 1000 --json databaseId,conclusion,status,event,createdAt,headBranch,workflowName,displayTitle > runs.json
gh run view <実行の ID> --json jobs
```

表にするもの: 実行の数(成功、失敗、取り消し)。失敗した実行の一覧(日時、ブランチ、失敗したジョブ)。失敗の原因は、見たものだけを 1 行で書き、見ていないものは「見ていない」と書く。

## 量

```sh
git diff --shortstat <基のブランチ> <開発のブランチ> -- <製品のコードのパス>
git show <版>:<ファイル> | wc -l
```

## 記録から取れないもの

次のものは、リポジトリと GitHub に残らない。仕事の初日から、別に記録する。

| 取れないもの | 代わりの記録 |
| --- | --- |
| 人が、口頭や、質問の画面で出した指摘 | `references/directive-log.md` の表に、その日のうちに書く |
| AI のセッションの作業時間と、トークン | セッションの記録から、別に集計する |
| 人が使った時間 | 人が申告する |
| 役割ごとの数(作者名と、GitHub のアカウントが、全部の役割で同じ場合) | ブランチの名前の決まりか、コミットの題の決まりで、役割を見分ける |
