import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig, type Plugin } from "vitest/config";

/** テストの PMTiles・Parquet (test/fixture*.pmtiles / .parquet) を ArrayBuffer として import できるようにする */
const pmtilesFixture: Plugin = {
  name: "pmtiles-fixture",
  load(id) {
    if (!id.endsWith(".pmtiles") && !id.endsWith(".parquet")) return null;
    const base64 = readFileSync(id).toString("base64");
    return `export default Uint8Array.from(atob("${base64}"), (c) => c.charCodeAt(0)).buffer;`;
  },
};

const INDEX_DIR = join(import.meta.dirname, "test/fixture-index");
const INDEX_ID = "virtual:index-fixture";

/** 番号の索引 (test/fixture-index/) を { 相対パス: ArrayBuffer } として import できるようにする */
const indexFixture: Plugin = {
  name: "index-fixture",
  resolveId: (id) => (id === INDEX_ID ? `\0${INDEX_ID}` : null),
  load(id) {
    if (id !== `\0${INDEX_ID}`) return null;
    const entries = readdirSync(INDEX_DIR, { recursive: true, encoding: "utf8" })
      .filter((path) => /\.(json|sst|zst)$/.test(path))
      .map((path) => {
        const base64 = readFileSync(join(INDEX_DIR, path)).toString("base64");
        return `${JSON.stringify(path)}: Uint8Array.from(atob("${base64}"), (c) => c.charCodeAt(0)).buffer`;
      });
    return `export default {${entries.join(",")}};`;
  },
};

export default defineConfig({
  // bench/ は手元で流す重い試験 (bench/vitest.config.ts)
  // 最初のテストは Worker の起動 (表とタイルの読み込み) を待つので、既定の 5 秒では足りないことがある
  test: { exclude: ["bench/**", "node_modules/**"], testTimeout: 20_000 },
  plugins: [
    pmtilesFixture,
    indexFixture,
    // cloudflare.config.ts を mode test で読む (表は手元の R2 の DATA に置く)
    cloudflareTest({ config: true }),
  ],
});
