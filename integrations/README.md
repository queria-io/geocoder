# 他のツールから使う

SQL やスプレッドシートの関数から Queria Geocoder を呼ぶためのコードと手順。どれも API (`https://geocoder.queria.io`) をそのまま呼ぶ。

| ツール | 置き場 | 使い方 |
|---|---|---|
| DuckDB | [`duckdb/`](duckdb/) | `SELECT * FROM geocode(['住所', ...])` |
| Google スプレッドシート | [`google-sheets/`](google-sheets/) | `=GEOCODE(A2:A100)` |
| Excel | [`excel/`](excel/) | Power Query のクエリ |

どれも API キーを使う。API キーは [queria.io の設定の「APIキー」](https://queria.io/settings/developer-keys) でログインして発行する。無料のキーは 1 分に 300 回・1 日 5 万回まで。どれも `/v1/forward/batch` でまとめて送る (Google スプレッドシートと Excel は POST で 25 件ずつ、DuckDB は GET で 10 件ずつ)。結果を公開するときは、レスポンスの `source.attribution` の出典も表示する。
