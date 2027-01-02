# Queria Geocoder

日本の住所を緯度・経度と地域コード（市区町村コード・国勢調査の小地域コード・地域メッシュコード）に変えるジオコーダーです。地図上の点から住所を取得すること、フォームの住所の入力補助（書きかけの住所の続きの候補）、町字 ID・郵便番号・小地域コード・3 次メッシュを互いに変換することもできます。

このリポジトリは、Queria が運用する API（geocoder.queria.io）のソースです。自分の Cloudflare アカウントで同じ API を動かすこともできます（[セルフホスト](#セルフホスト)）。

- API の説明: https://geocoder.queria.io/docs
- API 仕様（OpenAPI）: https://geocoder.queria.io/openapi.json
- 精度の比較と照合の規則: 日本の住所 1,420 件でほかの無料のジオコーダーと比較した結果と、Queria Geocoder の照合の規則（[BENCHMARK.md](https://github.com/queria-io/geocoder/blob/main/BENCHMARK.md)）
- 設計方針: 改修で守る 5 つの観点（精度・処理速度・メモリ使用量・データモデル・説明可能性）（[DESIGN.md](https://github.com/queria-io/geocoder/blob/main/DESIGN.md)）

```bash
curl -s -G https://geocoder.queria.io/v1/forward --data-urlencode "address=東京都千代田区紀尾井町1-3" \
  -H "Authorization: Bearer $QUERIA_API_KEY"
```

## 結果の保存と再利用

結果（座標・地域コード・住所の表記）は、期限なく保存し、自分のデータベースやファイルに入れ、再利用・再配布できる。地図に表示するかどうかも問わない。結果を公開するときは、レスポンスの `source.attribution` に入っている元データの出典を表示する。Queria の名前の表示は任意。

住所のデータは国・自治体のオープンデータ（アドレス・ベース・レジストリ、位置参照情報、登記所備付地図など）で、照合のコードも [FSL-1.1-MIT](LICENSE.md) で公開している。同じ API を自分で動かすこともできる（[セルフホスト](#セルフホスト)）。

## 利用条件

- API キーを `Authorization: Bearer` で渡す。`key` のクエリで渡せるのは、呼び出し元の Origin を登録したブラウザ用のキーだけ。キーは [queria.io](https://queria.io/settings/developer-keys) でログインして発行する
- 呼び出しの回数の上限は、無料のキーが 1 分に 300 回・1 日 5 万回、Pro のキーが 1 分に 3,000 回。超えると 429 を返す
- キーなしと無効なキーは 401、止めたキーと登録していない Origin からの呼び出しは 403 を返す
- 結果を公開するときは、レスポンスの `source.attribution` に入っている元データの出典を表示する（[結果の保存と再利用](#結果の保存と再利用)）
- geocoder.queria.io は、入力された住所と照合の結果を記録し、照合の改善と地域ごとの利用状況の集計に使う。IP アドレスなど、入力した人を特定できる情報は記録しない

## 正引きの件数制限

`/v1/forward` と `/v1/forward/batch` は、一致の度合いが最も高い候補だけを返すため、住所ごとの `limit`（1〜10）の既定値を 1 件にしています。市区町村名のない住所では、町名から推定して照合する市区町村を最大 10 件に絞るため、`limit` の上限も 10 件です。

`/v1/forward/batch` は GET と POST で同じ上限を適用します。住所が複数の市区町村に分かれると市区町村ごとに町字の表を読み込むため、1 回に指定できる住所は 25 件までです。住所ごとに `/v1/forward` と同じ `{ "address", "results" }` を、渡した住所と同じ順・同じ数で返します。

## 市区町村名のない住所

「霞が関1-3-1」のように市区町村名を書かない住所は、町字の名前からその町字を持つ市区町村を検索して照合する。候補にするのは、住所に書かれた町名・小字・丁目・番号（住居表示の街区符号か地番の本番）が最も深くまで実在する市区町村である（「霞が関1-3-1」なら、霞が関 1 丁目に 3 番がある市区町村）。候補が複数あるときは、座標の細かさの順（号・地番の点を持つ候補が先、町字の代表点しかない候補が後）、同じ細かさなら人口の多い順に並べて返し、各結果の `ambiguous` を `true`、`candidates` を候補の数にする。丁目を省いた町名（「学園南」）は、その町名の丁目を持つ市区町村をすべて候補にする。照合し直すのは人口の多い順に、`limit` の上限と同じ 10 の市区町村までです。

- 市区町村名のある住所でも、甲乙丙丁を書かない番号が甲乙丙丁だけ違う複数の地番に当たるとき（「甲288」と「乙288」があって「288」と書いた住所）は、`limit` 件まで候補を返し、`ambiguous` を `true` にする

## 正引きの地域指定

`/v1/forward` と `/v1/forward/batch` では、`local_government_code` で市区町村を絞れます。たとえば千代田区は、5 桁の市区町村コード `13101` と 6 桁の全国地方公共団体コード `131016` のどちらでも指定できます。6 桁目の検査数字が合わない場合は 400 `invalid_request` を返します。

GET ではクエリに、POST では JSON の文字列として指定します。一括変換ではすべての住所に適用します。都道府県だけで絞る場合は `prefecture_code`（2 桁）を指定します。両方を指定すると `local_government_code` を優先します。

`include=codes` で取得する応答の `codes.city_code` は 5 桁です。

## 逆引きで取得する住所と距離

`GET /v1/reverse` に `latitude`、`longitude` と `include=address` を指定すると、近くの住所を `address` に返します。`address.distance` は、指定した座標からその住所の点までの距離をメートルで表します。近くの住所を取得できない場合は `address` が `null` になります。

## 住所の入力補助

`GET /v1/autocomplete?address=…` は、途中まで書いた住所の続きの候補（都道府県・市区町村・町字・番地）を返す。フォームの住所の入力欄で使う。

任意の `session` を渡せます。同じ session の autocomplete の呼び出しは、まとめて 1 件と数えます。入力欄に入力を始めるたびに新しい値を作ってください（UUID を推奨）。1 つの session は 50 回の呼び出しか、最初の呼び出しから 180 秒で終わります。その後に同じ値で呼ぶと、新しい 1 件として数えます。値には半角英数字・`_`・`-` の 8〜64 文字を使えます。

```bash
curl -s -G https://geocoder.queria.io/v1/autocomplete --data-urlencode "address=東京都千代田区紀尾"
```

- 書いた住所の頭から、都道府県・市区町村・町字の名前と前方一致で照合する。都道府県と郡は省いてもよい
- 市区町村まで書いてあれば、その市区町村の町字を返す。町字まで書いてあれば、その町字と続く番地（住居表示の街区符号か地番の本番）を返す
- 候補ごとに町字 ID（`street_address_code` は `/v1/codes/street_address/…` にそのまま渡せる 13 桁）・郵便番号（町字に 1 つに決まるときだけ）・代表点を返す
- `max_level`（`prefecture`・`city`・`street_address`）で候補の深さの上限を決められる。`max_level=city` なら、町字まで書いても「東京都千代田区」のように市区町村を返す。省けば番地まで
- 市区町村名を書かない住所（「紀尾井町」）は、その町名を持つ市区町村を人口の多い順に補って返す。市区町村の候補が上限に足りないときも、書いたものを町名とみなして埋める
- 番地の後（号・枝番・建物名）まで書いてあれば、書いた町字と番地を返す。号の候補は返さない。駅や施設の名前は対象外

## 市区町村を一覧から選ぶ

`GET /v1/municipalities` で全国の市区町村を、`GET /v1/municipalities?prefecture_code=13` で東京都の市区町村だけを取得できます。`results` は全国地方公共団体コード（`local_government_code`）順です。政令指定都市の市と区は別の行なので、`count` は自治体数ではなく行数です。都道府県は `prefecture`、郡は `county`、市区町村は `city`、政令指定都市の区は `ward` です。

## 郵便番号から住所を取得する

`GET /v1/postal-codes/{postal_code}` は日本郵便が公表する町域・ビル・大口事業所・私書箱の候補を返します。ハイフンは省略できます。

```bash
curl -s https://geocoder.queria.io/v1/postal-codes/163-0501 \
  -H "Authorization: Bearer $QUERIA_API_KEY"
```

- `results` には条件に合うすべての候補、`count` には候補数が入ります。複数件あるときは利用者が選べるようにしてください。掲載がない番号は 404、書式が違う場合は 400 です。
- `kind` は町域・ビルが `area`、大口事業所が `office`、私書箱が `po_box` です。住所の欄には `prefecture`、`city`、`town` を入れます。事業所の番地などは `address_detail`、建物名と階は `building` と `floor`、宛名は `office_name` です。値がない項目は null です。
- 例の番号では町域が「西新宿」、建物が「新宿野村ビル」、階が「１階」です。範囲の注記や階を含む元の町域は `town_raw` で確認できます。事業所の住所のカナは原典にありません。
- 出典は `queria/zipcode` の `addresses.postal_addresses` です。`source.version` はこの表を読んだ FDL コミット ID です。町字 ID や統計との対応は次の地域コード変換で確認できます。

たとえば `/v1/postal-codes/163-0501?prefecture_code=13&kind=area` で東京都の町域・ビルだけを取得できます。`local_government_code` は市区町村コード（5 桁）または全国地方公共団体コード（6 桁）を郵便番号データのコードと照合し、`prefecture_code` より優先します。政令指定都市の区は区のコードを指定してください。掲載のある番号で絞り込み後に候補が残らない場合は 200 と空の `results` を返します。

同じバージョンで再度照会するには、前回の郵便番号の応答から `source.version` を取得して `version` に渡します。公開一覧にないバージョン、期限切れのバージョン、撤回されたバージョンは 404 です。最新のバージョンへの切り替えは行いません。市区町村一覧と正引きは別のデータセットを使うので、ここで取得したバージョンを指定できません。

住所の正引きでは、照合できなかった建物名や部屋番号などを `unmatched_address` で確認できます。未照合の番地なども含むため、すべてを建物名として登録せず、入力者が確認できるようにしてください。

## 地域コードの変換

`GET /v1/codes/{体系}/{コード}` は、町字 ID・郵便番号・小地域コード・市区町村コード・3 次メッシュのどれか 1 つから、名前と代表点、区域が重なる他の体系のコードを返す。

```bash
curl -s https://geocoder.queria.io/v1/codes/postal_code/1020094
```

| 体系 | コード |
|---|---|
| `street_address` | 町字。全国地方公共団体コード（6 桁）とアドレス・ベース・レジストリの町字 ID（7 桁）を連結した 13 桁 |
| `postal_code` | 郵便番号（7 桁） |
| `small_area` | 国勢調査の小地域コード（9 桁、内訳区画は 11 桁） |
| `city` | 全国地方公共団体コード（5 桁か、検査数字つきの 6 桁） |
| `mesh_1km` | 標準地域メッシュ（3 次、8 桁） |

- 対応は japan_address_code の対応表（`address` スキーマの町字と小地域・郵便番号・3 次メッシュ、小地域と 3 次メッシュ）と同じ。郵便番号と小地域・3 次メッシュは直接の対応表が無いので、町字を経由した組を返す（`share` は null）
- 郵便番号は、ABR の町字マスタの番号と、町域名が一致したか町域が細分されていて全部同じ番号のものだけを使う。町域名の前方一致で当てた番号と、市区町村全体の番号（「以下に掲載がない場合」）は返さない
- `share` は、渡したコードの区域のうち、そのコードの区域に入る割合（面積か、町字と小地域の対応の種類から）。判定できなければ null
- 市区町村は名前と代表点と、コードの履歴（`history`）を返す。1970 年 4 月以降に合併などで使われなくなったコードも検索でき、区域を引き継いだ今の市区町村が `history.current` に、この市区町村が引き継いだ旧市区町村が `history.former` に入る

## 旧市区町村の値を今の市区町村に組み替える

`POST /v1/codes/city/current` は、市区町村コードごとの値を、今の市区町村ごとの合計にする。合併前の年の統計を今の市区町村で比較するのに使う。

```bash
curl -s https://geocoder.queria.io/v1/codes/city/current \
  -H "Authorization: Bearer $QUERIA_API_KEY" -H "Content-Type: application/json" \
  -d '{"rows":[{"code":"05201","values":{"population":300000}},{"code":"05362","values":{"population":9000}},{"code":"05363","values":{"population":8000}}]}'
```

- コードは 1970 年 4 月以降の全国地方公共団体コード（5 桁か 6 桁）。合併・編入で使われなくなったコードは、区域を引き継いだ今の市区町村に合算する。引き継ぎ先は e-Stat「市区町村を探す」の廃置分合の記録をたどったもの（`code.city_histories`）
- 結果は市区町村の単位（政令指定都市は市）で返す。区の値は市に合算する。政令指定都市とその区を両方渡すと 400
- 値は合算できる量（人口・世帯数・件数・金額）だけを渡す。率や平均は分子と分母を別の項目で渡し、組み替えた後に割る。合算する行のどれかで値が null なら、その項目は null
- データに無いコード（`unknown`）と、区域が複数の市区町村に分かれたコード（`split`）は `unallocated` に返し、どの市区町村にも合算しない
- 区域の一部だけが別の市区町村へ移った境界変更は反映しない

SQL で組み替えるときは `geocoder.code.city_histories` を結合する。

```sql
SELECT h.current_local_government_code, sum(t.value) AS value
FROM my_table t
JOIN geocoder.code.city_histories h ON h.local_government_code = t.local_government_code
GROUP BY h.current_local_government_code
```

## 照合しにくい住所

- 誤記は、市区町村名の書き損じだけを、前後の都道府県名・区名から市区町村が 1 つに決まるときに読み飛ばして照合する（「兵庫県戸市東灘区」）。町字と番号の書き損じは、照合できた階層までの結果になる
- 合併などで無くなった市区町村の名前で書いた住所は、範囲を引き継いだ今の市区町村に読み替えて照合する。町字まで照合できないものは、市区町村か都道府県までの結果になる
- 建物名・部屋番号は照合しない。番号より後ろの文字は `unmatched_address` に残す
- 座標は住所の代表点（号・街区・地番・町字の点）で、建物の位置ではない。番号の点がデータに無い町字は、町字の代表点になる（`coordinates_level` で確認できる）
- 照合の根拠（座標を取った点の出典と行、使った段）は `include=evidence` で確認できる

## 統計データとの結合

`include=small_area` を付けると、国勢調査の小地域コード（`small_area_code`）を返す。[Queria](https://queria.io) の公開データセットは同じコードで国勢調査のテーブルを持っているので、SQL で結合できる。

```sql
-- 東京都千代田区紀尾井町1-3 の small_area_code は 131010100
SELECT key_code, city_and_county, area_name, population, households
FROM e_stat.boundary.small_area_boundaries
WHERE key_code = '131010100'
```

## API の互換性

API のバージョンは、仕様書の `info.version` と GeoJSON の `result_info.api_version` に出している（今は `0.4.0`）。バージョンはセマンティックバージョニングで付け、1.0.0 からは、`/v1` で次を守る。1.0.0 より前は互換性を約束しないが、下の「変えないもの」を変えるときは変更履歴に書く。

- 変えないもの: パスとパラメーターの名前と意味、応答の項目の名前と型、列挙の値（`match_level`・`coordinates_level`・`evidence.point.point_type`・`evidence.steps` など）の意味、エラーの形（HTTP のステータスと `error.code`）
- 追加することがあるもの: 応答の項目、`include` の名前、列挙の値。使う側は、知らない項目と値を無視する
- 変わりうるもの: 照合の結果（座標、`match_level`、候補とその順）。データの毎月の更新と照合の改善で変わる。結果に使ったデータのバージョンは `source.version`（GeoJSON では `result_info.db_version`）に出す
- 変えないものを変えるときは `/v2` を作り、`/v1` は告知してから止める

## エラー

エラーは `{"error": {"code": "…", "message": "…"}}` の形で返す。`code` は HTTP のステータスごとに次の 1 つで、`message` は人が読む説明。

| ステータス | `code` | 意味 |
|---|---|---|
| 400 | `invalid_request` | 必須パラメーターの不足、形式の誤り、未定義のクエリパラメーターや JSON キー |
| 404 | `not_found` | コードがデータに無い、またはパスが無い |
| 405 | `method_not_allowed` | 使えない HTTP メソッド（`Allow` ヘッダーに使えるものを書く） |
| 401 | `invalid_key` | キーが無いか、正しくない |
| 401 | `key_expired` | キーの有効期限が切れた |
| 403 | `key_suspended`・`origin_not_allowed` | 止めたキーか、キーに登録していない Origin |
| 403 | `api_not_allowed` | キーでこの API を許可していない |
| 413 | `payload_too_large` | `POST /v1/forward/batch` の本文が 1 MiB を超えた |
| 429 | `rate_limited` | 呼び出しの回数が上限を超えた（`Retry-After` に待つ秒数） |
| 429 | `quota_exceeded` | アカウントの月間枠を使い切った（`Retry-After` に翌月 1 日までの秒数） |
| 500 | `internal` | 住所や境界のデータを読めない |

## 変更履歴

本番に出した変更（API の追加、照合の結果の変化、データのバージョン）は [GitHub Releases](https://github.com/queria-io/geocoder/releases) に書く。

## セルフホスト

自分の Cloudflare アカウントの Worker として、同じ API を動かせる。API は、自分の R2 バケットにコピーしたデータを読む。data.queria.io から取るのはコピーするときだけで、API を呼ぶたびには取らない。Node.js・pnpm・[uv](https://docs.astral.sh/uv/) が要る。

Workers の[有料プラン](https://developers.cloudflare.com/workers/platform/pricing/)（月 5 ドル）が要る。住所の照合は 1 回に数百 ms〜2 秒ほどの CPU 時間を使うので、無料プランの上限（1 回 10 ms）を超え、多くのリクエストがエラー（1102）になる。R2 には約 11 GB を置くので、保管料もかかる。

```bash
cd worker
pnpm install
pnpm exec cf auth login
export CLOUDFLARE_ACCOUNT_ID=…   # アカウントが複数あるときだけ。ダッシュボードの右側に出るアカウント ID
pnpm exec cf r2 buckets create --name geocoder-data --location-hint apac
```

`--location-hint apac` で、バケットをアジア太平洋に置く。日本から使うなら、こちらのほうが速い。

ダッシュボードの R2 の「API トークンの管理」で、[API トークン](https://developers.cloudflare.com/r2/api/tokens/)（S3 互換の鍵）を作る。権限は「オブジェクトの読み取りと書き込み」、対象は作ったバケットだけでよい。表示された鍵を環境変数に入れる。

```bash
export AWS_ENDPOINT_URL=https://<アカウント ID>.r2.cloudflarestorage.com
export AWS_ACCESS_KEY_ID=…
export AWS_SECRET_ACCESS_KEY=…
export AWS_REGION=auto
```

住所のテーブルと境界タイルをバケットにコピーして、デプロイする。

```bash
# 先に worker/README.md の手順で FDL CLI をインストールする
pnpm mirror
curl -fL -o /tmp/boundaries-20261027.pmtiles https://assets.queria.io/boundaries/boundaries-20261027.pmtiles
pnpm exec cf r2 objects put boundaries/boundaries-20261027.pmtiles --bucket-name geocoder-data --file /tmp/boundaries-20261027.pmtiles
rm /tmp/boundaries-20261027.pmtiles
pnpm self-host
```

`https://geocoder.<アカウントのサブドメイン>.workers.dev` で API が動く。設定は [`worker/cloudflare.config.ts`](https://github.com/queria-io/geocoder/blob/main/worker/cloudflare.config.ts) の `self-host` にある。

- `pnpm mirror` は、`https://data.queria.io/datasets/queria/geocoder/` の今のバージョンを `worker/mirror/` に写してから、`s3://geocoder-data/datasets/queria/geocoder/` にコピーする。郵便番号検索用に `queria/zipcode` も同じ構成でコピーする。コピーしたバージョンのテーブルは、データセットのバージョンが変わるまで同じ。バケット名を変えるときは `R2_BUCKET` に入れ、`cloudflare.config.ts` の `self-host` のバケット名も合わせる
- データの更新は月に 1 回ほど（Queria の更新に合わせる）。最新のデータにするときは `pnpm mirror` をもう一度実行する。既存のファイルは内容を照合して再利用するので、新しいファイルだけをコピーする。自分でデータを更新するので、API を呼ぶときに Queria のサーバーは使わず、Queria への料金もかからない。前のバージョンだけが使うファイルはバケットに残る
- `pnpm mirror` は data.queria.io への要求を 1 分に 240 回までに間引くので、トークンなしの上限（IP アドレスごとに 1 分 300 回）の中でコピーできる。最初のコピーは約 6,800 ファイル・約 11 GB で、30 分ほどかかる。読み込みが途中で止まったファイルは何度か取り直す。それでも止まったら、もう一度実行すれば続きからコピーする
- 境界タイルは設定の `BOUNDARY_TILES_FILE` が指すファイルに固定される。新しい境界を使うときは、`worker/cloudflare.config.ts` の値を書き換え、そのファイルを同じ手順でバケットに置いてデプロイし直す
- API キーの照合と回数の上限は付けていない。外に公開するときは、Cloudflare の WAF のレート制限などで上限をかける
- 入力の住所と座標は Queria に送られない。API の呼び出しで Queria に届く通信はない
- リクエストのログ（入力した住所）は記録しない

## このリポジトリ

- 直下: ジオコーダーが読むテーブルを作る Queria のデータセット `geocoder`（このページの以下）
- [`worker/`](https://github.com/queria-io/geocoder/blob/main/worker/README.md): geocoder.queria.io を出す Cloudflare Worker（API と API の説明のページ）
- [`coverage/`](https://github.com/queria-io/geocoder/blob/main/coverage/README.md): 登記所備付地図の筆ごとに、ジオコーダーが地番から筆の点を返せるかを示す Queria のデータセット `geocoder_coverage`
- [`examples/addresses.csv`](https://github.com/queria-io/geocoder/blob/main/examples/addresses.csv): `POST /v1/forward/batch` を試すための住所の CSV（役所などの住所と、郡や都道府県を省いたものなど書き方を変えたもの）

開発への参加の手順（テストの実行、手元で API を動かす方法）は [CONTRIBUTING.md](https://github.com/queria-io/geocoder/blob/main/CONTRIBUTING.md) にある。

ライセンスは [FSL-1.1-MIT](LICENSE.md)。自分や自社のために使う・動かす・直すのは自由で、同じものを他社向けのサービスとして提供することだけを禁じる。各バージョンは公開から 2 年たつと MIT License になる。答えの項目名は Queria の [Ontology](https://github.com/queria-io/ontology)（デジタル庁の GIF の語）にそろえている。`format=geojson` は [abr-geocoder](https://github.com/digital-go-jp/abr-geocoder)（デジタル庁）の `/geocode` と同じ形で返す。

## データセット

元にするのは Queria の公開データセット [address_br](https://github.com/queria-io/dataset-address-br)（アドレス・ベース・レジストリ）、e_stat（国勢調査の小地域境界と市区町村コードの履歴）、nlftp（国交省の街区・大字町丁目レベル位置参照情報）、codh（CODH の歴史的行政区域データセット）、japan_address_code（町字と小地域・郵便番号・3 次メッシュの対応表）、[estimated_parcels](https://github.com/queria-io/dataset-estimated-parcels)（任意座標系の登記所備付地図の筆の推定位置）、[municipal_chiban](https://github.com/queria-io/dataset-municipalities)（市区町村が公開した地番参考図）、[municipal_chibanzu](https://github.com/queria-io/dataset-municipal-chibanzu)（任意座標系の登記所備付地図の筆に対応した市区町村の地番図の区画）。取得はせず、それを読んで次のテーブルを作る。

| テーブル | 中身 |
|---|---|
| `town.towns` | 町字の名前・別名・代表点と、代表点が入る小地域 |
| `town.index_town_name` | 町字ごとの名前・丁目・小字と、その町字にある番号（街区符号・地番の本番）の索引。市区町村名を書かない住所から、その住所を持つ市区町村を検索するのに使う |
| `town.index_former_city` | 合併などで無くなった市区町村の名前から、その範囲を引き継いだ今の市区町村を検索する索引。旧市区町村名で書いた住所の照合に使う |
| `address.blocks` | 住居表示の街区（「○番」）の代表点 |
| `address.residences` | 住居表示の住居（「○号」）の代表点 |
| `address.prefectures`・`address.cities` | 都道府県・市区町村の名前と代表点 |
| `address.residential_addresses` | 住居表示の住所（街区符号 `block_number`、住居番号 `residence_number` は「3-2」のように 1 列）と代表点 |
| `address.parcels` | 地番の住所（地番 `land_number` は「45-11」のように 1 列）と代表点（座標の付く筆は一部だけ） |
| `address.location_reference_blocks` | 国交省の位置参照情報の街区・地番の親番の点を町字に付けたもの |
| `address.point_candidates` | 住所ごとの代表点の候補（出典ごとに 1 行） |
| `address.points` | 住所ごとに選択した代表点（代表点のある住所のみ。出典が複数あれば優先順位の高い 1 つ） |
| `address.point_priorities` | 代表点の種類・出典ごとの優先順位と、地価公示の標準地で計測した誤差 |
| `town.index_area` | 住所の照合に使う区域の索引。大字・町、丁目、小字を連結した名前を、ABR と位置参照情報（過去のバージョンを含む）の表記のまま持つ。丁目に分かれた大字・町は、丁目を省いた名前も持つ |
| `code.links` | 町字・郵便番号・小地域・3 次メッシュのコードの対応。japan_address_code の対応表を、検索する向きの両方に並べ直したもの。`/v1/codes` が読む |
| `code.small_areas` | 国勢調査の小地域の名前と代表点。`/v1/codes` が読む |
| `code.city_histories` | 1970 年 4 月以降の市区町村コード（今は無いものを含む）と、その区域を引き継いだ今の市区町村（政令指定都市の区は市にまとめる）。`/v1/codes` が旧市区町村のコードを検索するのと、統計を今の市区町村に組み替えるのに読む |
| `address.index_number` | 住所の照合に使う番号の索引のうち、町字のテーブルに無い番号の点（番号を振る区域で引く地番、地番の親番、位置参照情報の街区・地番）。区域・番号・出典ごとに 1 行 |
| `address.index_residence_exact` | 完全一致で補完する住居番号の点。市区町村が公開した住居表示台帳から、既存の街区に照合でき、住居番号と位置が一意な点を収録 |
| `address.reverse_parcels` | 座標から地番を検索する（`/v1/reverse` の `include=parcel`）ための、任意座標系の登記所備付地図の筆に 1 対 1 で対応した市区町村の地番図の区画。地番図のほかの区画と公共座標の筆に重なるところを除いた範囲（GeoJSON）と、原典の大字・丁目・小字・地番を持つ |

住居表示・地番のテーブルと番号の索引（`residential_addresses`・`parcels`・`index_number`・`index_residence_exact`）は市区町村（`local_government_code`）ごと、町字のテーブルと照合の区域（`towns`・`index_area`）は都道府県（`prefecture_code`）ごと、町名の索引（`index_town_name`）は名前の 1 文字目の文字コードを 64 で割った余り（`name_bucket`）ごと、コードの対応（`links`）は体系とコードの頭 2 桁（`system`・`code_prefix`）ごと、小地域（`small_areas`）は都道府県ごと、逆引きの地番の区画（`reverse_parcels`）は市区町村と 1km メッシュ（`local_government_code`・`mesh_1km_code`）ごとにファイルを分けてある。ファイルの中は、町字のテーブルと `index_area` は `local_government_code` の順、住居表示・地番のテーブルは町字ごとのキーの順、`index_number` と `index_residence_exact` は `area_id` の順、`index_town_name` は `name_key` の順に並べてある。市区町村や町字で絞って読むと、Parquet のフッターの統計から当たる行グループだけを読めばよい。行グループの大きさは `dbt_project.yml` で決めている。座標は `geometry` ではなく `longitude` / `latitude` の数値の列で持つ。

`towns` の列のうち、照合の規則にかかわるものは次のとおり。

- `point_level`: 代表点の作り方。`town` は町字自身の代表点、`parent_town` は代表点の無い小字などに同じ大字・町の代表点を使ったもの、`oaza_mean` は大字・町にも代表点が無いときに同じ大字・町の小字などの代表点の平均、`isj_oaza` はそれも無いときに位置参照情報の大字・町丁目の点を名前で当てたもの、`address_mean` はそれも無いときにその町字の地番と街区・地番の親番の点の平均、`oaza_address_mean` は同じ大字・町の町字のそれの平均。どれも無い町字は NULL
- `has_chome`: この町字か同じ大字・町のどれかに丁目があれば true。町名のすぐ後の数字を丁目と読むかどうかに使う
- `land_numbering_street_address_id`: この町字の地番が振られている町字。小字が起番でなければ大字・町の町字 ID
- `is_parcel_unique`: `land_numbering_street_address_id` の町字の中で地番が 1 つに決まれば true。false は小字ごとに地番が振られた大字・町で、小字を省いた地番の住所は当てない
- `postal_code`: ABR の町字マスタの値。無ければ japan_address_code の `town_postal_codes` で町域名が一致し、町字に 1 つに決まる番号
- `small_area_code`: 代表点が入る国勢調査の小地域。町字と小地域は 1 対 1 ではない
- `displayed_address_flag`: 住居表示を実施した町字なら true
- `land_numbering`: 地番がこの町字自身に振られていれば `here`、別の町字（`land_numbering_street_address_id`）に振られていれば `elsewhere`

`index_former_city` の `is_single_prefecture` が true の名前は、同じ名前の旧市区町村が 1 つの都道府県にしか無い。都道府県名の無い住所では true の名前だけを使う。

## ビルド

```bash
git clone https://github.com/queria-io/dataset-shared.git shared  # 更新は git -C shared pull
uv sync
scripts/build.sh   # fdl clone → dbt → fdl commit で公開まで行う
```

address_br の更新（毎月）の翌日に、`.github/workflows/sync.yml` が作り直し、作り直したデータを置き直すために本番のビルドを実行する。
