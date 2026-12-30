import { execFileSync } from "node:child_process";
import { build } from "esbuild";
await build({
  stdin: {
    contents: execFileSync(
      "git",
      ["show", (process.argv[2] ?? "d47cb4b") + ":countries/be/src/index.ts"],
      { encoding: "utf8" },
    ),
    resolveDir: process.cwd() + "/src",
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: ".cache/base.mjs",
});
