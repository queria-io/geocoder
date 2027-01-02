# geocoder

日本の住所と座標・地域コードを相互に引く API。geocoder.queria.io で出している。API のバージョンが 1.0.0 より前は答えの形を変えることがある (変えるときは変更履歴に書く)。

`/v1/*` は API キーを照合してから処理する ([src/api/app.ts](src/api/app.ts))。キーは `Authorization: Bearer` で受け (`key` のクエリは Origin を登録したブラウザ用のキーだけ)、照合と回数の上限は queria.io の照合の Worker (`queria-api-keys`) を service binding (`KEYS`) で呼んで決める。キーなしと無効なキーは 401、止めたキーと登録していない Origin は 403、上限を超えると 429 で、どれもデータを読む前に返す。`KEYS` が無いとき (セルフホスト・`pnpm dev`・試験) は照合しない。places-search は entrypoint `Internal` で呼び、places-search の入口で照合した呼び出しをここでは数えない。

DuckDB もデータベースも使わない。地図用に R2 (`queria-assets`) へ置いた境界の PMTiles
から、点の入るタイルを Range で 1 枚だけ読み、点を含む多角形を
JS で探す。町丁目が当たれば、そのコードの頭 5 桁が市区町村、頭 2 桁が都道府県になる。
海沿いなどで町丁目に入らない点だけ、市区町村・都道府県のタイルを読みに行く。

## URL

入口は Hono と @hono/zod-openapi。仕様書は `GET /openapi.json`（OpenAPI 3.1）で、型と入力の検査も同じ定義から作る。判定のロジック (`src/lookup.ts`) は Hono に依らない純関数のまま。

項目名と段の値は Queria の vocabulary (デジタル庁の GIF の語) にそろえる。`format=geojson` だけ abr-geocoder の答えと同じ名前で返す。既定の答えは最小限にして、ほかは `include` で頼んだときだけ足す。
頼んだ組の項目は、値が無くても null で入れる。

```
GET /v1/forward?address=東京都千代田区紀尾井町1-3
```

```json
{
  "results": [{
    "full_address": "東京都千代田区紀尾井町1-3",
    "unmatched_address": null,
    "latitude": 35.679107, "longitude": 139.736395,
    "match_level": "residence_number",
    "coordinates_level": "residence_number",
    "local_government_code": "131016"
  }],
  "source": { "dataset": "queria/geocoder", "version": "geocoder-20261101", "attribution": "「アドレス・ベース・レジストリ」（デジタル庁）…を加工して作成" }
}
```

- `match_level` は住所がどこまで当たったか、`coordinates_level` は座標を取った点の段。番号まで当たってもその点に
  座標が無ければ町字の代表点で埋め、`coordinates_level` が町字の区切り (`larger_section_town`・`chome`・`small_administrative_unit`) になる。
  町字にも代表点が無ければ、上の町字の代表点 (`larger_section_town`) か市区町村の代表点 (`city`) になる。どれも代表点で、建物の位置ではない
- `/v1/forward` と `/v1/forward/batch` では、`local_government_code` に 5 桁の市区町村コード（例 `13101`）か 6 桁の全国地方公共団体コード（例 `131016`）を文字列で指定すると、その市区町村に絞れます。6 桁目の検査数字が合わない場合は 400 `invalid_request` を返します。
- GET のクエリと POST の JSON で同じ指定ができます。一括変換ではすべての住所に適用し、`prefecture_code` より優先します。応答の `codes.city_code` は 5 桁です。
- 照合できなければ `results` は空です。一致の度合いが最も高い候補だけを返すため、住所ごとの `limit`（1〜10）の既定値を 1 件にしています。市区町村名のない住所では、町名から推定して照合する市区町村を最大 10 件に絞るため、`limit` の上限も 10 件です。
- `/v1/forward/batch`（GET・POST）では、住所が複数の市区町村に分かれると市区町村ごとに町字の表を読み込むため、1 回に指定できる住所は 25 件までです。
- `include` (カンマ区切り): `match` (score)・`structured_address` (住所の区切り)・`ids` (アドレス・ベース・レジストリの ID と、`/v1/codes` に渡せる 13 桁の `street_address_code`)・
  `codes` (都道府県・市区町村コード、郵便番号、地域メッシュ)・`small_area` (国勢調査の小地域コード。境界タイルを 1 枚読む)・
  `evidence` (照合の根拠。座標を取った点の出典と行の鍵、照合した区域と番号、照合で使った段)
- `language`: `ja` (既定) か `en`。`en` では `full_address` をローマ字で返す (`1-3 Kioicho, Chiyoda-ku, Tokyo`)。ローマ字の無い住所は日本語のまま。ほかの項目は変わらない。`/v1/reverse?include=address` でも使える
- `format`: `json` (既定)・`geojson` (abr-geocoder の /geocode と同じ FeatureCollection、abr-geocoder の項目は全部入る)・
  `csv` (1 件 1 行、BOM 付き UTF-8。入れ子は `structured_address.prefecture` のような列にほどく。出典は `X-Attribution` ヘッダに URL エンコードで入れる)
- `source.dataset` は結果に使った Queria のデータセット (所有者/名前)、`source.version` はそのバージョン、`source.attribution` は出典表示 (複数は「 / 」でつないだ 1 つの文字列)。答えを載せるときは出典も一緒に載せる

住所は URL エンコードして渡す。日本語をそのまま URL に入れると、Worker に届く前に Cloudflare の入口が本文の無い 400 を返す。
ブラウザや多くの HTTP ライブラリは自分で直すが、curl は直さない。

```bash
curl -s -G https://geocoder.queria.io/v1/forward --data-urlencode "address=東京都千代田区紀尾井町1-3" --data-urlencode "include=codes,small_area"
```

```
GET /v1/reverse?latitude=35.6812&longitude=139.7671
```

```json
{
  "latitude": 35.6812, "longitude": 139.7671,
  "local_government_code": "131016",
  "small_area_code": "13101001001",
  "match_level": "small_area",
  "source": { "dataset": null, "version": "boundaries-20261027", "attribution": "「国勢調査 境界データ（小地域）」（総務省統計局、e-Stat）を加工して作成" }
}
```

- `small_area_code` は国勢調査の小地域 (KEY_CODE) で、住所の町字 (`street_address_id`) とは別のもの。
  町字との対応は japan_address_code の town_small_areas
- `local_government_code` は今の市区町村。小地域は令和 2 年の区域なので、そのあとに再編された市区町村 (2024 年の浜松市の区) では
  `small_area_code` の頭 5 桁と違う。小地域の市区町村が今の境界に無いときは、点が入る今の市区町村を返す
- `match_level` は点が実際に入った区画の階層 (`small_area`・`city`・`prefecture`)。どこにも入らなければ `null`
- `include=codes` で都道府県・市区町村コードと地域メッシュを足す
- `include=address` で近くの住所を足す。市区町村の町字の代表点から近い 3 つを選び、その町字の街区・住居の点まで寄せる
  (150m より遠ければ町字の代表点)。`address.distance` は指定した座標からその点までの距離をメートルで返します。町字の形は持っていないので、境目の近くでは隣の町字を返すことがある
- `include=parcel` で点を含む筆の地番を足す (`parcel`)。任意座標系の登記所備付地図の筆に 1 対 1 で対応した市区町村の地番図の区画
  (`address.reverse_parcels`) から引く。点を含む区画がちょうど 1 つで、辺の上 (1cm 以内) でなく、同じ場所に公共座標の登記所備付地図の筆や
  地番図のほかの区画が重ならず、区画が境界タイルで決めた市区町村 (政令市は区) のものであるときだけ返し、ほかは null。
  地番図の無い市区町村も null。読むのはその市区町村の、点の入る 1km メッシュのファイル 1 つだけ。`address` は近くの点の住所のままで、
  この地番に置き換えない

  ```json
  "parcel": {
    "land_number": "…", "larger_section_town": "…", "chome": null, "small_administrative_unit": null,
    "registry_map": { "file": "….xml", "fude_id": "H…", "url": "https://…" },
    "municipal_map": { "url": "https://…" }
  }
  ```

  大字・丁目・小字・地番は登記所備付地図の値をそのまま返す。小字は原典に無ければ null で、近くの住所や他のデータから補わない。
  null は小字が無いことを意味しないので、大字・丁目・地番だけを完全な所在地として扱わない
- `source.dataset` は、`include=address` で住所を、`include=parcel` で地番を返したときだけ `queria/geocoder`。境界タイルだけを読んだときは null
- 座標が数値でない・範囲外は 400

```
GET /v1/autocomplete?address=千代田区紀尾井町&limit=3
```

任意の `session` を渡せます。同じ session の autocomplete の呼び出しは、まとめて 1 件と数えます。入力欄に入力を始めるたびに新しい値を作ってください（UUID を推奨）。1 つの session は 50 回の呼び出しか、最初の呼び出しから 180 秒で終わります。その後に同じ値で呼ぶと、新しい 1 件として数えます。値には半角英数字・`_`・`-` の 8〜64 文字を使えます。

```json
{
  "address": "千代田区紀尾井町",
  "results": [
    { "address": "東京都千代田区紀尾井町", "level": "street_address", "prefecture_code": "13", "local_government_code": "131016", "street_address_id": "0056000", "street_address_code": "1310160056000", "number": null, "postal_code": "1020094", "latitude": 35.681411, "longitude": 139.73495 },
    { "address": "東京都千代田区紀尾井町1番", "level": "block_number", "number": "1", … },
    { "address": "東京都千代田区紀尾井町2番", "level": "block_number", "number": "2", … }
  ],
  "source": { "dataset": "queria/geocoder", "version": "geocoder-…", "attribution": "…" }
}
```

- 照合の規則 (`forward.ts`) は使わず、頭から都道府県・市区町村・町字の名前と前方一致で照合する (`src/autocomplete.ts`)。町字の名前は書いた側と辞書の両方を同じ形 (`prefixKey`) にそろえるので、漢数字・「丁目」の書き方 (「丸の内1-1」の「1-」も含む)・異体字・ひらがなとカタカナの違いは正規化される。照合の正規化 (`src/locate/norm.ts`) と違って「ノ」「ケ」などは残すので、書きかけの名前 (「丸の」) も前方一致で当たる
- 市区町村より先は、書かれた市区町村の町字の表と、町字が決まれば住居表示・地番の表だけを読む
- 番地は住居表示の町字なら街区符号 (`block_number`)、地番の町字なら地番の本番 (`land_number`、点は同じ本番の筆の点の平均)
- 市区町村名の無い住所は、町名の索引 (`index_town_name`) でその町名を持つ市区町村を引き、人口の多い順に上限の数まで補う。町字を市区町村から 1 つずつ順に並べ、番地はその後。市区町村の候補が上限に足りないときも同じ方法で埋める
- 番地の後 (号・枝番・建物名) まで書いてあれば、書いた町字と番地を返す。号の候補は返さない
- `max_level` (`prefecture`・`city`・`street_address`) は候補の深さの上限。それより先まで書いてあれば、書いた住所を含むその階層の候補を返す。上限より先の表は読まない

```
GET /v1/codes/postal_code/1020094
```

```json
{
  "system": "postal_code", "code": "1020094",
  "name": null, "latitude": null, "longitude": null,
  "prefecture_code": "13", "city_code": "13101", "local_government_code": "131016",
  "related": {
    "street_address": [{ "code": "1310160056000", "name": "東京都千代田区紀尾井町", "latitude": 35.681411, "longitude": 139.73495, "share": null }],
    "postal_code": [], "small_area": [], "mesh_1km": []
  },
  "source": { "dataset": "queria/geocoder", "version": "geocoder-20261201-…", "attribution": "…" }
}
```

- 体系は `street_address` (町字。全国地方公共団体コード 6 桁と町字 ID 7 桁をつないだ 13 桁)・`postal_code`・`small_area`・`city` (5 桁か 6 桁)・`mesh_1km` (3 次メッシュ)
- `related` は区域が重なる他の体系のコード。対応は直下の `code.links` (japan_address_code の town_small_areas・town_postal_codes・town_meshes・small_area_meshes を引く向きに並べ直したもの) を引くだけで、ここでは当てない。直接の対応表が無い組 (郵便番号と小地域、郵便番号とメッシュ) は、`code.links` を作るときに町字を経由して組にしてあり、`share` は null
- `share` は渡したコードの区域のうち、そのコードの区域に入る割合。分からなければ null
- 名前と代表点は、町字は `town.towns`、小地域は `code.small_areas`、市区町村は `address.cities` の表から引く。メッシュは中心を計算し、郵便番号は名前も点も返さない。郵便番号とメッシュの `local_government_code` は、対応する町字がすべて同じ市区町村にあるときだけ入る
- 市区町村は名前と代表点だけを返し、`related` は空
- 体系が無い・コードの形が合わないと 400、データに無いと 404

### 郵便番号の住所候補

`GET /v1/municipalities` は正引きで読み込む市区町村の一覧と同じバージョンを使います。都道府県を指定したときは全国地方公共団体コードの上 2 桁で絞り込みます。

`GET /v1/postal-codes/{postal_code}` は `datasets/queria/zipcode/` の最新のバージョン（`version` を指定した場合は公開中の指定バージョン）から `addresses.postal_addresses` を開きます。郵便番号順に並んだ Parquet を読み、該当する番号の候補を地域と種別で絞り込み、候補と件数を返します。全国地方公共団体コード、町域の原文、事業所名、番地等の順で並べ、同じ場合は残りの列で順序を決めます。null は後ろに並べます。API のバージョンと郵便番号データのバージョンは別に管理します。表が未公開または読み取りに失敗した場合は 500 です。

## ページ

出すのは API と仕様書だけ。`/` は `/docs` へ転送する。

アイコンと共有画像は `site/brand/` (元は `mark.svg`・`og.svg`、PNG と ico は `gen.py` で作る)。`pnpm build:web` で `public/` に置き、Workers の static assets で出す。

## デプロイ

Cloudflare の Workers Builds で、production ブランチへのマージで本番に出る (ルート `worker`、デプロイ `pnpm run deploy`。
ビルドもこの中で走る)。
main へのマージでは stg の `queria-geocoder-stg` (https://geocoder.stg.queria.io) に出る
(デプロイ `pnpm run deploy:stg`。ビルドもこの中で走る)。stg は API キーを stg の Queria で照合し、住所の表は本番と同じ data.queria.io から読む。

住所の表は data.queria.io のデータセット queria/geocoder を、data-gateway へのサービスバインディング (`GATEWAY`、entrypoint は `Internal`) で読む。
この入口は同じ Cloudflare アカウントの Worker 用で、トークンなしで公開データを読める。R2 のバインディングでは読まない。

読んだ refs・バージョンのファイル・Parquet の範囲は、拠点の Cache API に置く (`src/data/source.ts` の `cachedStore`。refs は 60 秒、
ほかは 1 日)。冷えた isolate でも、拠点に置いたものは data.queria.io まで取りに行かない。Sync で main が進めば、デプロイなしで
新しいバージョンを読む (`DATA_PIN` で固定していなければ)。production と main 以外のブランチのビルドは止めてある (確認用のビルドは
設定の二重持ちが要るため)。PR では `.github/workflows/worker.yml` が試験・型・整形を見る。

main へのマージでは本番に出ない。main に入ったのに本番に出ていない変更は、`.github/workflows/release-pr.yml` が
main → production のリリース PR に並べる。この PR を「Create a merge commit」でマージすると本番に出る。
Squash でマージすると production に main に無いコミットができ、次のリリース PR が衝突する。
マージしたら、リリース PR に並んだ変更のうち、使う側に見えるもの (API の追加、照合の結果の変化) を GitHub Releases に書く。
タグは本番に出した日 (`2026-11-09` の形)。

### SDB の索引

住所の照合で行を絞って読む表 (`town.towns`・`town.index_area`・`town.index_town_name`・`address.parcels`・`address.residential_addresses`・
`address.index_number`・`address.index_residence_exact`) は、バインディング `INDEX` (R2) があれば
[static-db-builder](https://github.com/queria-io/static-db-builder) (SDB) の索引から引く。本番と stg が `INDEX` を持つ。
無ければデータセットの Parquet から読む (照合の結果は同じ)。

- 索引は [sdb.config.ts](sdb.config.ts) で宣言する。引くキー (市区町村コード・町字・区域など) の順に行を並べ、約 128 KiB (圧縮前) のブロックに分けて 1 ファイルにする。Worker は引くキーのブロックだけを Range で読む。どのブロックにどのキーがあるかの一覧は、isolate の起動時に読んで保持する
- 町字の表には、市区町村コードで引く索引 (入力補助・逆引き) と、町字のコードで 1 件だけ引く索引 (照合した町字の住所と座標) の 2 つがある。同じ表の複数のキーはまとめて渡し、同じブロックを 1 回だけ読む
- 読んだブロックは拠点の Cache API に置き、直近の 8 MB は isolate にも残す。R2 の読み込みが失敗したら 1 回だけ読み直す (Parquet と同じ)
- 地番は、都道府県コードを 4 で割った余りごとの 4 ファイルに分ける (SDB が R2 に置けるファイルは 1 GiB まで)
- `area_id` はデータセットのバージョンごとに振り直すので、Worker はほかの表も索引を作ったバージョンで読む。`DATA_PIN` が索引のバージョンと違えば、索引を使わず、固定したバージョンの Parquet を読む
- `pnpm deploy:index` が索引を作り、R2 に置いて検査し、使用中のバージョンを切り替え、古いバージョンを 3 つ残して消す。環境変数は `CLOUDFLARE_ACCOUNT_ID`・`R2_ACCESS_KEY_ID`・`R2_SECRET_ACCESS_KEY`。バケットは `R2_INDEX_BUCKET` (既定 `geocoder-index-stg`)、データセットのバージョンは `SDB_FDL_VERSION` (番号か commit の ID。既定は最新) で変える。Worker は 1 分ごとに使用中のバージョンを確かめるので、データの更新ではデプロイし直さない
- 全国分の作成は約 20 分で、約 3 GB・23 ファイルになる。並べ替えの一時ファイルに 25 GB ほどのディスクを使う
- 作成中は数千ファイルを何度も読み、data.queria.io の上限 (IP アドレスごとに 1 分 300 回) を超える。先に `fdl mirror https://data.queria.io/datasets/queria/geocoder/ mirror` でフォルダにコピーし、そのパスを `SDB_FDL_FOLDER` に渡す (既定は `mirror`)
- `.github/workflows/index.yml` が、Apply (データの作り直し) のあとに写しと `pnpm deploy:index` を行い、stg (`geocoder-index-stg`)、本番 (`geocoder-index`) の順にバケットの `v2/` へ置く
- 別の環境の `INDEX` を `cloudflare.config.ts` に足す前に、バケットを `pnpm exec cf r2 buckets create --name <バケット> --location-hint apac` で作り、索引を置く。バケットが無いままデプロイすると、デプロイがバケットを自動で作り、場所を選べない (同じ名前で作り直しても場所は変わらない)。索引が無いと Worker は住所を照合できない
- 列・索引の設定・static-db-builder のバージョンを変えたら、`pnpm exec sdb build` で [src/sdb.generated.ts](src/sdb.generated.ts) を書き換え、`node --import tsx scripts/make-index-fixture.mts` でテストの索引も作り直す。`pin` の `current` が変わったときは、今ある索引を新しい Worker が読めない。ブランチで Index のワークフローを起動して新しい索引を置いてから、マージして Worker をデプロイする。デプロイ済みの Worker は、前の索引を読み続ける

## 精度

境界タイルは地図用に形を簡略化している (z13、タイル 1 枚を 4096 に刻む)。境目のすぐ近くの点は
隣の区画を返すことがある。`bench/` で全国の境界の表 (簡略化なし) と比べる。

```bash
uv run --with 'duckdb>=1.4,<2' python bench/truth.py 2000 > bench/points.csv
pnpm tsx bench/run.ts bench/points.csv
# 境目から 3m 以内の点だけで測る
uv run --with 'duckdb>=1.4,<2' python bench/truth-border.py 3000 > bench/border.csv
pnpm tsx bench/run.ts bench/border.csv
```

正引きは、実際の住所と座標の組 (地価公示・指定避難所・介護サービス事業所から各 1,000 件) を
本番の API に流し、当たった段・市区町村の一致・座標の誤差 (中央値・90%・95%・100m 超・1km 超) を出す。
元の座標は建物や土地の位置なので、こちらが返す代表点との差も誤差に入る。
本番に流すときは `QUERIA_API_KEY` に API キーを渡す。

```bash
uv run --with 'duckdb>=1.4,<2' python bench/truth-forward.py 1000 > bench/truth-forward.csv
QUERIA_API_KEY=qa_... pnpm tsx bench/forward-eval.ts bench/truth-forward.csv bench/forward-eval.jsonl
```

冷えた isolate の固定費は、本番と同じ Parquet を手元に置いて CPU の分を測る (R2 を待った時間は本番のログの `r2_ms`)。

```bash
PARQUET_DIR=<town・city・pref の Parquet> CITY=082201 pnpm vitest run -c bench/vitest.config.ts bench/cold-start.test.ts
```

## 開発

```bash
pnpm test
```

テストのタイル `test/fixture.pmtiles` は `test/make-fixture.py` で作る。

## FDL のミラーを更新するとき

`fdl mirror` を含む FDL CLI と DuckDB の Iceberg 拡張を使います。以下のコマンドで CLI をインストールし、`fdl` を PATH に通してください。

```bash
uv tool install 'fdl-cli==0.54.0'
```

`pnpm mirror` で公開中のバージョンのファイルと削除情報を取得します。初回は空の保存先を使い、以降は同じフォルダに差分を取得してください。別のツールで取得した既存のフォルダは先に退避してください。ローカルの Iceberg メタデータは絶対パスを含みます。保存先を移動したら、もう一度ミラーを更新してから索引を作成してください。

SDB 0.27.0 の索引作成時には、手元の Iceberg を DuckDB で開き、削除行を除外して読み取ります。Iceberg 拡張の初回インストールにはネットワーク接続が必要です。
