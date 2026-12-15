# アイコンの対応表と、利用の条件

構成の定義の `icon` に書ける名前と、アイコンの利用の条件を定める。対応表の実体は `scripts/icons.json` で、この文書の表は、その一覧である。

## 方針

- このスキルは、アイコンの画像のファイルを同梱しない。draw.io に入っている図形を、名前で指す。画像は、draw.io が描く
- 図形の名前は、draw.io の版で変わることがある。対応表は、draw.io を入れたコンテナ(`rlespinasse/drawio-desktop-headless`、2026-12-16 時点の `latest`)で、全部のキーを 1 回描いて確かめた

## AWS(draw.io の `mxgraph.aws4`)

AWS の図形には、2 つの形がある。

- **サービスのアイコン**(色の付いた四角の中に、白い絵): サービスの全体を指すときに使う。キーは `aws.<名前>`
- **リソースのアイコン**(枠の無い絵): サービスの中の 1 つのもの(関数、バケット、キュー)を指すときに使う。キーは `aws.res.<名前>`

サービスのアイコン:

| 分類 | キー |
| --- | --- |
| compute | `aws.lambda`、`aws.ec2`、`aws.fargate`、`aws.ecs`、`aws.eks`、`aws.ecr`、`aws.batch`、`aws.app_runner` |
| database | `aws.dynamodb`、`aws.rds`、`aws.aurora`、`aws.elasticache`、`aws.timestream`、`aws.redshift` |
| network | `aws.api_gateway`、`aws.cloudfront`、`aws.route_53`、`aws.elastic_load_balancing`、`aws.vpc` |
| analytics | `aws.kinesis_data_streams`、`aws.kinesis_data_firehose`、`aws.glue`、`aws.athena`、`aws.quicksight` |
| integration | `aws.sqs`、`aws.sns`、`aws.eventbridge`、`aws.step_functions`、`aws.appsync`、`aws.mq` |
| storage | `aws.s3`、`aws.elastic_file_system`、`aws.backup` |
| security | `aws.waf`、`aws.cognito`、`aws.secrets_manager`、`aws.key_management_service`、`aws.identity_and_access_management`、`aws.certificate_manager` |
| management | `aws.cloudwatch`、`aws.cloudtrail`、`aws.systems_manager` |
| iot | `aws.iot_core` |
| ml | `aws.sagemaker`、`aws.bedrock` |

リソースのアイコン:

| 分類 | キー |
| --- | --- |
| compute | `aws.res.lambda_function` |
| database | `aws.res.rds_instance`、`aws.res.table` |
| network | `aws.res.application_load_balancer`、`aws.res.network_load_balancer`、`aws.res.internet_gateway`、`aws.res.nat_gateway`、`aws.res.endpoints` |
| integration | `aws.res.queue`、`aws.res.topic` |
| storage | `aws.res.bucket` |
| management | `aws.res.cloudwatch_logs` |
| iot | `aws.res.sensor` |
| general | `aws.res.users`、`aws.res.user`、`aws.res.client`、`aws.res.mobile_client`、`aws.res.traditional_server`、`aws.res.internet`、`aws.res.generic_database` |

分類(`category`)は、アイコンの色を決める。色は、draw.io の AWS の図形の既定の色に合わせた。

## Google Cloud(draw.io の `mxgraph.gcp2`)

draw.io に、名前で指せる図形として入っているのは、青い六角形の中に白い絵を置いた形のアイコンである。キーは `gcp.<名前>`。

`gcp.cloud_run`、`gcp.cloud_functions`、`gcp.compute_engine`、`gcp.container_engine`、`gcp.app_engine`、`gcp.cloud_sql`、`gcp.cloud_spanner`、`gcp.cloud_bigtable`、`gcp.cloud_datastore`、`gcp.cloud_memorystore`、`gcp.cloud_storage`、`gcp.bigquery`、`gcp.cloud_pubsub`、`gcp.cloud_dataflow`、`gcp.cloud_scheduler`、`gcp.cloud_tasks`、`gcp.cloud_load_balancing`、`gcp.cloud_cdn`、`gcp.cloud_armor`、`gcp.cloud_dns`、`gcp.cloud_nat`、`gcp.virtual_private_cloud`、`gcp.identity_aware_proxy`、`gcp.cloud_iam`、`gcp.key_management_service`、`gcp.container_registry`、`gcp.logging`、`gcp.cloud_iot_core`、`gcp.cloud_endpoints`

Google Cloud の現在の意匠のアイコン(色の付いた、六角形でない絵)は、draw.io では、名前で指す図形ではなく、画像を図に埋め込む形で入っている。現在の意匠を使うときは、下の「画像を埋め込む方式」に従う。

## 対応表に無い図形を使う

1. draw.io で、使う図形を 1 つ置き、「スタイルの編集」を開く
2. AWS は、`resIcon=mxgraph.aws4.<名前>`(サービス)か `shape=mxgraph.aws4.<名前>`(リソース)の `<名前>` を読む。Google Cloud は、`prIcon=<名前>` を読む
3. 定義の `icon` に、オブジェクトで書く(`references/definition-format.md` の「icon の値」)。何度も使うなら、対応表と同じ形の JSON を作り、`build_drawio.py --icons <ファイル>` で渡す
4. 書き出した画像で、アイコンが出ていることを確かめる。名前が誤っていると、何も描かれない

## 画像を埋め込む方式

draw.io に名前で指せる図形が無いアイコンは、画像のデータを図に埋め込む。`--icons` で渡す JSON に、次の形で書く。

```json
{"myicons.some_service": {"lib": "image", "image": "data:image/svg+xml,<base64 のデータ>", "w": 48, "h": 48}}
```

この方式では、アイコンの画像のデータが、`.drawio` のファイルと、`--icons` のファイルに入る。そのファイルを人に渡すと、アイコンの画像を配ることになる。渡す前に、下の条件を、提供元の頁で確かめる。

## 利用の条件(2026-12-16 に確かめた範囲)

| 提供元 | 頁 | 頁にあった記述 | 頁に無かった記述 |
| --- | --- | --- | --- |
| AWS | AWS Architecture Icons(<https://aws.amazon.com/architecture/icons/>) | 構成図を作るために、顧客とパートナーがアイコンを使うことを認める。白書、発表の資料、データシート、ポスターにアイコンを載せてよい。ほかの会社の道具に入っているライブラリで、図を作ってよい | アイコンのファイルそのものを、配り直す条件 |
| Google Cloud | Google Cloud icons(<https://cloud.google.com/icons>) | アイコンの一式の説明と、ダウンロードの案内 | 利用の条件、配り直す条件。頁が指す利用規約(<https://policies.google.com/terms>、<https://cloud.google.com/product-terms>)が、アイコンに当てはまるかの記述 |
| draw.io | 製品に入っている図形のライブラリの注意書き(`stencils/LICENSE`) | 図形のライブラリを、特定の会社の製品に組み込むことを禁じる。利用者が作った図(書き出した画像と文書)には、この制限を当てない | — |

確かめ方は、頁を取得して、その文面を読む道具に通した結果である。頁の原文を、人の目で読んでいない。

この範囲から、このスキルは次のように扱う。

- AWS と Google Cloud のアイコンの画像のファイルを、同梱しない。配り直す条件を、どちらの頁でも確かめられなかったためである
- 同梱する例の画像は、AWS の構成図 1 枚にする。Google Cloud の例は、定義と `.drawio`(図形の名前だけを持つ)を置き、書き出した画像は置かない
- 利用する人が、提供元からアイコンを入手して、自分の図に埋め込むことは、このスキルの範囲の外である。条件は、利用する人が確かめる
