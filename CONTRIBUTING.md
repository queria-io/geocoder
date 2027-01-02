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

手元の設定は `worker/cloudflare.config.ts` の `development` です。数 GB の写しを作らずに済むよう、住所の表は `https://data.queria.io/datasets/queria/geocoder/` から、境界タイルは `https://assets.queria.io/boundaries/` から、HTTP の Range で読みます。試した住所に要る範囲だけを読むので、data.queria.io の上限（IP アドレスごとに 1 分 300 回のファイルの読み）にはふつう当たりません。

- 正引きの照合の規則は [BENCHMARK.md](BENCHMARK.md#queria-geocoder-の照合の規則) にあります。規則を足すときは、この一覧に 1 文で書けるものにしてください
- PR では、GitHub Actions の精度チェック（`.github/workflows/accuracy.yml`）が住所の一覧を照合し、main で最後に計測した結果より悪くなっていれば失敗にします。結果はジョブの Summary に出ます

## データセット（直下）

ジオコーダーが読む表は dbt で作ります（`models/`）。表の列・並び・行グループは `worker/` の読み方に合わせているので、片方だけ変えないでください。モデルを変えた PR も、精度チェックが表を作り直して照合を比べます。

## PR

国別の開発は [AGENTS.md](AGENTS.md#country-development) に従い、各国につき `main` 向けの PR を 1 件にまとめます。作業前に既存の Draft PR も確認し、工程ごとの変更は同じブランチにコミットして PR 本文を更新します。

- コミットメッセージは [Conventional Commits](https://www.conventionalcommits.org/ja/v1.0.0/) で書きます
- [DESIGN.md](DESIGN.md) の 5 つの観点（精度・処理速度・メモリ使用量・データモデル・説明可能性）への影響を PR に書きます
- API の応答の項目や形式を変えるときは、OpenAPI の差分も PR に含めます
