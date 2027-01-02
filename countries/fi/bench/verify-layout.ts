// Search each input key with both SDB clients. No individual keys in the report.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createClient, loadManifest } from "static-db-builder/client";
import { search } from "../src/sdb.generated";
import { localBucket } from "./store";

async function main() {
  const roots = process.argv.slice(2);
  if (roots.length !== 2) throw Error("Expected two index roots");
  const layouts = await Promise.all(
    roots.map(async (root) => {
      const from = localBucket(root);
      const manifest = await loadManifest(search, { from });
      return { manifest, db: await createClient(search, { from, manifest }) };
    }),
  );
  const [a, b] = layouts;
  if (
    a.manifest.sourceVersion !== b.manifest.sourceVersion ||
    a.manifest.revision === b.manifest.revision
  )
    throw Error("Expected distinct layouts of one source");
  const counts = new Map<string, number>();
  let keys = 0,
    rows = 0;
  async function check() {
    if (!counts.size) return;
    const wanted = [...counts.keys()];
    const left = await a.db.entries.lookup.many(wanted);
    const right = await b.db.entries.lookup.many(wanted);
    if (left.length !== right.length) throw Error("Different result lengths");
    for (const [i, { k, v }] of left.entries()) {
      if (k !== right[i].k || v !== right[i].v)
        throw Error("Different result at row " + (rows + i));
      const n = counts.get(k);
      if (!n) throw Error("Unexpected key or excess result");
      counts.set(k, n - 1);
    }
    if ([...counts.values()].some((n) => n !== 0))
      throw Error("Missing result");
    keys += counts.size;
    rows += left.length;
    counts.clear();
  }
  const input = createInterface({
    input: createReadStream(".cache/layout-keys.jsonl"),
    crlfDelay: Infinity,
  });
  for await (const line of input) {
    const { k, n } = JSON.parse(line);
    counts.set(k, n);
    if (counts.size >= 4096) await check();
  }
  await check();
  if (!keys) throw Error("Empty verification");
  console.log(
    JSON.stringify({
      keys,
      rows,
      versions: layouts.map((x) => x.manifest.revision),
    }),
  );
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
