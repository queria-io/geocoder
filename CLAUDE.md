# CLAUDE.md

Queria のジオコーダー。住所と座標・地域コードを相互に引く。データとロジックを 1 つのリポジトリに置き、
同じ PR で一緒に直す。

- 直下: ジオコーダーが読む表を作る dbt のデータセット (Queria の `geocoder`)。address_br・e_stat・nlftp を読んで
  local_government_code 順の Parquet にする (行グループは町字の表が 4,096 行、市区町村ごとの表が 8,192 行、ほかは 30,720 行)。毎月 `.github/workflows/sync.yml` が作り直す
- `coverage/`: 地番の照合範囲のデータセット (Queria の `geocoder_coverage`)。全国の筆 (約 2 億行) を読むので、直下とは別のデータセットにして
  `.github/workflows/coverage.yml` が作り直す。直下の公開中の `address.points`・`town.towns` を読み、町字と地番の名前は直下の `macros/` (リンク) でそろえる
- `worker/`: Cloudflare Workers の API。DuckDB もデータベースも使わない。逆引き (`/v1/reverse`) は R2 の境界 PMTiles (`include=parcel` の地番は直下のデータセットの `address.reverse_parcels`)、
  正引きは直下のデータセットの Parquet を Range で読む。住所の照合で行を絞って読む表 (町字・照合の区域・町名の索引・地番・住居表示・番号の索引) は、`INDEX` (R2) があれば
  SDB (static-db-builder) の索引から引く (`worker/sdb.config.ts`、引く側は `worker/src/data/indexed.ts`)。索引は `.github/workflows/index.yml` で作り直し、Worker はほかの表も索引を作ったバージョンで読む

改修では [DESIGN.md](DESIGN.md) の 5 つの観点（精度・処理速度・メモリ使用量・データモデル・説明可能性）で影響を確認し、PR に記載する。

表の列・並び・行グループは `worker/` の読み方に合わせて決めている。片方だけ変えない。これらの表の列を変えたら、`worker/scripts/index-source.ts` の列も合わせ、`worker/src/sdb.generated.ts` を作り直す。

`worker/` は DuckLake のカタログを読まず、DuckLake が書いた Parquet を直接読む。そのために守ること:

- 表は毎回まるごと作り直す (`materialized='table'`)。incremental にすると DuckLake が削除ファイルを持ち、
  Parquet だけを読む `worker/` が消したはずの行まで返す
- `worker/` が読むファイルは FDL の最新のバージョンの目録で決める。古いバージョンのファイルは
  保持期間を過ぎると消えるので、作り直したら必ず指す先を切り替える

## 文書の書き方

README・BENCHMARK.md・DESIGN.md・PR 本文・コメントは、技術文書として一般的な用語で書く。言い換えのための平易な和語や造語を使わない。

- 使う: 比較、比較方法、評価指標、回答率、照合、再照合、代表点、出典、優先順位、処理速度、応答時間、メモリ使用量、データモデル、結合キー、説明可能性、検証方法、ベンチマーク、精度チェック、今後の改善点
- 使わない: 比べ、比べ方、答えあり、当て直し、物差し、関門、出どころ、つなぎ方、確かめ方、速さ、データの形、まだ届いていないところ、次に直すところ
- PR 本文には変更内容と検証方法を書く

## API

- このリポジトリが提供するのは API (geocoder.queria.io/v1) と仕様書 (/docs・/openapi.json) だけ。`/` は /docs へ転送する
- API キーとアカウントは queria.io のものを使う
- API のレスポンスの項目や形式を変えるときは、OpenAPI の差分として PR に出す

## コマンド

```bash
# データセット (直下)
uv sync
scripts/build.sh            # dbt で作って fdl commit

# API (worker/、パッケージマネージャーは pnpm)
cd worker
pnpm test                   # vitest (Workers ランタイム)
pnpm typecheck
pnpm check                  # oxlint + oxfmt --check
```

## 正引きの照合

住所は都道府県・郡・市区町村・区の名前の木で頭から読み (`worker/src/read.ts`)、町字から先は照合の索引 (`worker/src/locate/`) で引く。
規則は BENCHMARK.md の「照合の規則」に 1 文ずつ書いたものだけにする。照合に失敗したときだけ動く段は足さない。

## 変更の出し方

国別の開発は [AGENTS.md](AGENTS.md#country-development) に従い、各国につき `main` 向けの PR を 1 件にまとめます。作業前に既存の Draft PR も確認し、工程ごとの変更は同じブランチにコミットして PR 本文を更新します。

`main` への直接コミットはしない。PR にして出し、マージは人間が行う。コミットメッセージは Conventional Commits。
本番 (geocoder.queria.io) に出るのは production ブランチへのマージ。main → production のリリース PR は merge commit でマージする (`worker/README.md` のデプロイ)。
