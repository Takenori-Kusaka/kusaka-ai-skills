# kusaka-ai-skills

> 文面とスクリプトは AI が書いた。人は、まだ確かめていない。

AI のコーディングエージェントと進める仕事で使う、手順と道具を、スキルとして集めたリポジトリである。1 つのスキルは、1 つの仕事を受け持ち、手順(`SKILL.md`)、詳しい型と基準(`references/`)、決まった処理のスクリプト(`scripts/`)、動く例(`assets/`)を持つ。

スキルの形式は、Agent Skills の仕様(<https://agentskills.io/specification>)に合わせた。Claude Code では、プラグインとしても入れられる。

## スキルの一覧

「根拠」の列の語は、`docs/design-policy.md` の「4. 根拠の表示」で定める。「経験 1 件」は、1 つの仕事で使い、効いたと作り手が見たもので、あり・なしを比べていない。

### diagrams

| スキル | いつ使うか | 根拠 |
| --- | --- | --- |
| `architecture-diagram` | システムの構成図を作るとき、直すとき。提供元の公式のアイコンを使い、定義の JSON から draw.io のファイルを作る | 経験 1 件 |

### review

| スキル | いつ使うか | 根拠 |
| --- | --- | --- |
| `cold-read` | 成果物を人に見せる前。経緯を知らない読み手に、成果物だけを読ませて、分かりにくい所と食い違いを見つける | 経験 1 件 |
| `understanding-gaps` | 成果物を外に出す前。人がまだ中身を見ていない所を挙げ、人の判断を記録する | 経験 1 件 |

### delivery

| スキル | いつ使うか | 根拠 |
| --- | --- | --- |
| `session-cost` | 仕事の費用と ROI を報告するとき。セッションの記録から、役割ごとのトークンと人の時間を集計する | 経験 1 件 |
| `comparison-doc` | 複数の構成や方式を比べる資料を作るとき。1 つに決めず、観点 × 選択肢の表で出す | 経験 1 件 |
| `pre-ship-check` | 成果物を外の相手に渡す直前。渡す形にしたものの上で、中身と手順を確かめる | 経験 1 件 |
| `retrospective-facts` | 振り返りを始める前と、仕事の初日。記録から、評価を混ぜずに事実を集める | 経験 1 件 |

### slides

| スキル | いつ使うか | 根拠 |
| --- | --- | --- |
| `slide-deck` | 元になる文書から、決まった読み手に向けた説明のスライドを作るとき | 経験 複数 |

## 取り込み方

必要なスキルだけを選ぶ。最初から全部を入れない。

### 写して入れる

選んだスキルを、利用する側のリポジトリの `.claude/skills/` に写す。写した中身は、利用する側のリポジトリに入るので、記録を残す仕事と、外に渡す成果物では、こちらを使う。Node.js が要る。

```sh
git clone https://github.com/Takenori-Kusaka/kusaka-ai-skills.git
cd kusaka-ai-skills
node scripts/skills-sync.mjs --list
node scripts/skills-sync.mjs --target <利用する側のリポジトリ> cold-read pre-ship-check
```

`<利用する側のリポジトリ>/.claude/skills/manifest.json` に、このリポジトリのコミットと、ファイルごとの sha256 が記録される。写しが、記録とずれていないかは、次で確かめる。ずれがあると、終了コードが 1 になる。

```sh
node scripts/skills-sync.mjs --target <利用する側のリポジトリ> --check
```

### プラグインで入れる

Claude Code で、このリポジトリをマーケットプレイスとして登録し、プラグインを選んで入れる。実体は、利用する人の端末に置かれ、利用する側のリポジトリには入らない。

```sh
claude plugin marketplace add Takenori-Kusaka/kusaka-ai-skills
claude plugin install review@kusaka-ai-skills
```

プラグインの名前は、`diagrams`、`review`、`delivery`、`slides` である。入れたスキルは、`/review:cold-read` のように、プラグインの名前を前に付けて呼ぶ。

### 直すとき

直しは、このリポジトリに戻す。写しを、利用する側で直さない。

## 設計の方針

何をスキルにするか、スキルをどう作るかは、`docs/design-policy.md` に定めた。新しいスキルを足すとき、既存のスキルを直すときは、この方針に照らす。全部のスキルが方針の形に合っているかは、次で検査する。

```sh
node scripts/lint-skills.mjs
```

外で公開されているスキルは、このリポジトリに写さない。使ってみたものを、`catalog/external.md` に、出どころ、版、ライセンスと一緒に書く。

方針に、まだ合っていない所は、`docs/known-gaps.md` に書いてある。

## 見た目と語調

色、書体、版面、語調、図の作法の定義は、kusaka-brand が正本である。このリポジトリのスキルは、その定義を参照し、値を写して持たない。

## 確かめたこと、確かめていないこと

- AI が確かめた: 各スキルのスクリプトを、元になった仕事と別の題材で 1 回動かした。スクリプトの無いスキルは、別の題材で、手順を 1 回たどった。`scripts/lint-skills.mjs` と `scripts/skills-sync.mjs` を実行した
- 確かめていない: 人による確認(全部のファイル)。スキルを、新しい仕事で、最初から最後まで使った結果。上の取り込みのコマンドのうち、GitHub から取得するもの(このリポジトリを、まだ公開していない時点で書いた)

## ライセンス

コードは MIT License(`LICENSE`)、文書は CC BY 4.0(`LICENSE-docs`)である。図の中の、提供元のアイコンの権利は、それぞれの提供元にある。
