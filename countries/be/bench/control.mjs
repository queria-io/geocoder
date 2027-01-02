import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { build } from "esbuild";

// Pin all local imports, including spelling and estimation, to one revision.
const revision = execFileSync(
  "git",
  [
    "rev-parse",
    "--verify",
    "--end-of-options",
    (process.argv[2] ?? "d47cb4b") + "^{commit}",
  ],
  { encoding: "utf8" },
).trim();
const dir = mkdtempSync(".cache/control-");
try {
  execFileSync("tar", ["-xf", "-", "-C", dir], {
    input: execFileSync("git", ["archive", revision, "src"]),
  });
  await build({
    entryPoints: [dir + "/src/index.ts"],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: ".cache/base.mjs",
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
