// Worker の設定。--mode で出し先を選ぶ
// - 指定なし (cf deploy・cf build は production): 本番 (geocoder.queria.io)
// - stg: stg (geocoder.stg.queria.io)。pnpm run deploy:stg
// - development: 手元の開発 (pnpm dev)。cf dev の既定
// - self-host: 自分の Cloudflare アカウントへのデプロイ (pnpm self-host)
// - test: テスト (vitest.config.ts)
// - bench: 精度チェック (.github/workflows/accuracy.yml)
// アイコンと共有画像は pnpm build:web で public/ に置き、静的アセットとして返す。/v1・/docs・/openapi.json は Worker が返す
import { bindings, defineConfig } from "cf/config";

const compatibilityDate = "2025-12-01";
const entrypoint = "src/index.ts";
// 境界タイルのファイル。新しい境界を使うときは、すべての mode で同じ値に書き換えてデプロイし直す。
// セルフホストでは、そのファイルをバケットにもコピーする
const BOUNDARY_TILES_FILE = bindings.text("boundaries-20261027.pmtiles");
const DATA_URL = bindings.text("https://data.queria.io/");
const DATA_SOURCE = bindings.text("datasets/queria/geocoder/");
// バージョンを固定するときだけ番号か commit の ID を書く。空なら最新に従う
const DATA_UNPINNED = bindings.text("");
// geocoder の表 (town・city・pref) は data.queria.io のデータセット queria/geocoder を、data-gateway への
// サービスバインディングで読む。entrypoint の Internal は Queria の API の Worker 用の入口で、トークンなしで公開データを読める。
// 最新のバージョンを読む (src/data/source.ts)
const GATEWAY = bindings.worker({ worker: "queria-data-gateway", exportName: "Internal" });
const BUCKET = bindings.r2({ name: "queria-assets" });
// 市区町村名の無い住所だけの 25 件の一括変換は、CPU 時間が既定の上限 (30 秒) に近づくことがあるので、60 秒に上げる
const limits = { cpuMs: 60_000 };

export default defineConfig(({ mode }) => {
  switch (mode) {
    // キーの照合は stg の queria-api-keys-stg。
    // データは本番と同じ data.queria.io の公開データセットを読む。住所の照合で行を絞って読む表だけは、
    // pnpm deploy:index が R2 に置いた索引 (sdb.config.ts) から引く。
    // workers.dev と preview URL は出さない（入口は stg のドメインだけ）
    case "stg":
      return {
        worker: {
          name: "queria-geocoder-stg",
          compatibilityDate,
          compatibilityFlags: ["nodejs_compat"],
          entrypoint,
          limits,
          workersDev: false,
          previewUrls: false,
          observability: {
            enabled: true,
            headSamplingRate: 1,
            issues: { enabled: true },
            redactQueryString: true,
            logs: { invocationLogs: false },
          },
          domains: ["geocoder.stg.queria.io"],
          env: {
            BOUNDARY_TILES_FILE,
            DATA_URL,
            DATA_SOURCE,
            DATA_PIN: DATA_UNPINNED,
            BUCKET,
            INDEX: bindings.r2({ name: "geocoder-index-stg" }),
            GATEWAY,
            KEYS: bindings.worker({ worker: "queria-api-keys-stg" }),
          },
        },
      };
    // 表は data.queria.io を、境界タイルは assets.queria.io を、どちらも公開の URL から HTTP の Range で読む。
    // 開発では数 GB のコピーを作らずに済ませるため。読むのは試した住所に要る範囲だけで、
    // data.queria.io の上限 (IP ごとに 1 分 300 回のデータファイルの読み) に当たらない。API キーの照合 (KEYS) と回数の上限は置かない
    case "development":
      return {
        worker: {
          name: "geocoder",
          compatibilityDate,
          compatibilityFlags: ["nodejs_compat"],
          entrypoint,
          workersDev: true,
          env: {
            BOUNDARY_TILES_FILE,
            DATA_URL,
            DATA_SOURCE,
            DATA_PIN: DATA_UNPINNED,
            ASSETS_URL: bindings.text("https://assets.queria.io/"),
          },
        },
      };
    // 住所の表と境界タイルは、自分の R2 バケットを読む。バケットへは pnpm mirror と README のコマンドで
    // data.queria.io と assets.queria.io からコピーする。Workers の有料プランが要る (無料プランの CPU 時間の上限を超える)。
    // API キーの照合 (KEYS) と回数の上限は置かない
    case "self-host": {
      // 表は DATA_SOURCE の下 (datasets/queria/geocoder/)、境界タイルは boundaries/ の下に置く。同じバケットでよい
      const bucket = bindings.r2({ name: "geocoder-data" });
      return {
        worker: {
          name: "geocoder",
          compatibilityDate,
          compatibilityFlags: ["nodejs_compat"],
          entrypoint,
          workersDev: true,
          env: {
            BOUNDARY_TILES_FILE,
            DATA_SOURCE,
            DATA_PIN: DATA_UNPINNED,
            DATA: bucket,
            BUCKET: bucket,
          },
        },
      };
    }
    // テストは表を手元の R2 (DATA) に置いて読む
    case "test":
      return {
        worker: {
          name: "queria-geocoder",
          compatibilityDate,
          compatibilityFlags: ["nodejs_compat"],
          entrypoint,
          env: {
            BOUNDARY_TILES_FILE,
            // geocoder の表の置き場 (FDL のデータセット)。最新のバージョンを読む (src/data/source.ts)
            DATA_SOURCE: bindings.text("78d98fba-a18d-44e1-b572-6346196f97fb/"),
            DATA_PIN: DATA_UNPINNED,
            BUCKET,
            // data.queria.io の中身。geocoder の表 (town・city・pref) を読む
            DATA: bindings.r2({ name: "queria" }),
          },
        },
      };
    // 精度チェック (bench/local/worker.ts)。本番の設定から、正引きに要るものだけを残す
    case "bench": {
      const commit = process.env.BENCH_COMMIT ?? "";
      return {
        worker: {
          name: "queria-geocoder-local",
          compatibilityDate,
          compatibilityFlags: ["nodejs_compat"],
          entrypoint: "bench/local/worker.ts",
          env: {
            // 作り直したときだけ scripts/local-version.py の目録を使う。
            DATA_SOURCE: bindings.text(
              commit ? "https://data.queria.io/datasets/queria/geocoder/" : "geocoder.json",
            ),
            DATA_PIN: bindings.text(commit),
            LOCAL_DATA: bindings.text("http://127.0.0.1:8788/"),
            // 境界タイル (boundaries/…) は公開の経路から読む (development と同じ)
            ASSETS_URL: bindings.text("https://assets.queria.io/"),
          },
        },
      };
    }
    case undefined:
    case "production":
      return {
        worker: {
          name: "queria-geocoder",
          compatibilityDate,
          compatibilityFlags: ["nodejs_compat"],
          entrypoint,
          limits,
          // 無料で geocoder.queria.io で出す。workers.dev は計測用に残す
          workersDev: true,
          previewUrls: true,
          observability: {
            enabled: true,
            headSamplingRate: 1,
            issues: { enabled: true },
            redactQueryString: true,
            logs: { invocationLogs: false },
          },
          domains: ["geocoder.queria.io"],
          env: {
            BOUNDARY_TILES_FILE,
            DATA_URL,
            DATA_SOURCE,
            DATA_PIN: DATA_UNPINNED,
            BUCKET,
            // 住所の照合で行を絞って読む表は、pnpm deploy:index が R2 に置いた索引 (sdb.config.ts) から引く
            INDEX: bindings.r2({ name: "geocoder-index" }),
            GATEWAY,
            // API キーの照合と上限。queria.io の queria-api-keys
            KEYS: bindings.worker({ worker: "queria-api-keys" }),
          },
        },
      };
    // 知らない mode (打ち間違い) で本番の Worker を出さない
    default:
      throw new Error(`Unknown mode: ${mode}`);
  }
});
