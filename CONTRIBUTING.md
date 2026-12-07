# 開発への参加

不具合の報告と改善の提案は [Issues](https://github.com/queria-io/geocoder/issues) で受け付けています。PR も歓迎します。

## API（`worker/`）

Node.js と pnpm を使います。

```bash
cd worker
pnpm install
pnpm test        # テスト。手元の小さなデータ（test/ のフィクスチャ）で動き、外に接続しない
pnpm typecheck
pnpm check       # oxlint と oxfmt
```

本物のデータで API を手元で動かすときは `pnpm dev` を実行します。`http://localhost:8787` で API が動きます。

```bash
pnpm dev
curl -G http://localhost:8787/v1/forward --data-urlencode "address=東京都千代田区千代田1-1"
```

手元の設定は `worker/wrangler.dev.jsonc` です。数 GB の写しを作らずに済むよう、住所の表は `https://data.queria.io/datasets/queria/geocoder/` から、境界タイルは `https://assets.queria.io/boundaries/` から、HTTP の Range で読みます。試した住所に要る範囲だけを読むので、data.queria.io の上限（IP アドレスごとに 1 分 300 回のファイルの読み）にはふつう当たりません。

- 住所の正規化（`worker/src/normalize/`）は [abr-geocoder](https://github.com/digital-go-jp/abr-geocoder) の写しです。上流と同じファイル名・規則名・順番を保ちます（[`worker/upstream/`](worker/upstream/README.md)）
- PR では、GitHub Actions の精度チェック（`.github/workflows/accuracy.yml`）が住所の一覧を照合し、本番の結果より悪くなっていれば失敗にします。結果はジョブの Summary に出ます

## データセット（直下）

ジオコーダーが読む表は dbt で作ります（`models/`）。表の列・並び・行グループは `worker/` の読み方に合わせているので、片方だけ変えないでください。モデルを変えた PR も、精度チェックが表を作り直して照合を比べます。

## PR

- コミットメッセージは [Conventional Commits](https://www.conventionalcommits.org/ja/v1.0.0/) で書きます
- [DESIGN.md](DESIGN.md) の 5 つの観点（精度・処理速度・メモリ使用量・データモデル・説明可能性）への影響を PR に書きます
- API の応答の項目や形式を変えるときは、OpenAPI の差分も PR に含めます
