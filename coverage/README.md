# geocoder_coverage

登記所備付地図の筆ごとに、[ジオコーダー](https://geocoder.queria.io)がその地番から筆の点を返せるか、親番や町字の点までかを示す Queria のデータセットです。

| テーブル | 中身 |
|---|---|
| `address.parcel_coverages` | 筆ごとの照合範囲（`coverage`）、点の出典（`point_source`）、町字までしか引けない理由（`reason`） |
| `address.coverage_by_town` | 町字ごとに、筆の数を照合範囲と点の出典で集計したもの |

点は geocoder データセットの `address.points` から、ジオコーダーと同じ規則で選びます。町字と地番の名前は、geocoder と同じマクロ（`macros/` は直下の `macros/` へのリンク）でそろえます。筆は geospatial の `cadastral_maps.parcels`、町字と小地域の対応は japan_address_code の `address.town_small_areas` を読みます。

## ビルド

全国の筆（約 2 億行）を読むので、geocoder とは別のデータセットにしています。`.github/workflows/coverage.yml` が、geocoder の Apply の翌日（毎月）と、`coverage/` を変えたときに作り直します。手元では、リポジトリの直下に dataset-shared を置いてから実行します。

```bash
git clone https://github.com/queria-io/dataset-shared.git shared  # リポジトリの直下
cd coverage
../shared/scripts/build-fdl.sh   # fdl clone → dbt → fdl commit で公開まで行う
```
