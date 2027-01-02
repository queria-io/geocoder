// Give both sets of five candidates the same DAR evidence and stable reordering.
import { readFileSync, writeFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { forward, parse, open, type Site } from "../src/index";
import { localBucket } from "./local_bucket";
import { score, type Label } from "./score";
type Row = Label & { id: string };
type Hits = Parameters<typeof score>[1][number];
const bucket = localBucket("public/sdb");
const load = (name: string) => JSON.parse(readFileSync(".cache/" + name + ".json", "utf8"));
for (const panel of ["geofa-dev", "geofa-test"]) {
  const labels: Row[] = load(panel);
  const kinds = new Map(labels.map((r) => [r.id, r.pattern]));
  const inputs: Row[] = load(panel + "-paired");
  const sql: Hits[] = load("gsearch-" + panel + "-paired");
  if (inputs.length !== sql.length) throw Error("Panel length mismatch");
  const pairs = inputs.map((r, i) => ({ r, h: sql[i] })).filter(({ r }) => r.pattern === "bare");
  const rows: Row[] = [],
    dk: Hits[] = [],
    gsearch: Hits[] = [],
    dk5: Hits[] = [],
    sql5: Hits[] = [],
    native: Hits[] = [];
  let unsupported = 0;
  const client = await open(bucket);
  for (const housing of ["single_family", "multi_family"] as const) {
    const target = housing === "multi_family";
    for (const batch of chunks(
      pairs.filter(({ r }) => (kinds.get(r.id) === "multifamily") === target),
      25,
    )) {
      const queries = batch.map(({ r }) => r.address);
      const a = await forward(bucket, queries, true);
      const b = await forward(bucket, queries, true, 5, { housing });
      const key = (x: Hits[number]) => parse(x.street + " " + x.house_number)?.keys[0];
      const all = batch.flatMap(({ h }, i) => [...h, ...a[i].results]);
      const keys = all.map(key).filter((k): k is string => !!k);
      const sites = (await client.entries.lookup.many([...new Set(keys)])).map(
        (r) => JSON.parse(r.v) as Site,
      );
      const reorder = (hits: Hits) => {
        const flags = hits.map((x) => {
          const match = sites.filter(
            (s) =>
              s[0] === x.street &&
              s[1] === x.house_number &&
              s[2] === x.codes?.postal_code &&
              Math.abs(s[6] - x.latitude) < 1e-6 &&
              Math.abs(s[7] - x.longitude) < 1e-6,
          );
          if (match.length !== 1) return undefined;
          return !!match[0][10]?.length === target;
        });
        if (flags.includes(undefined)) {
          unsupported++;
          return hits;
        }
        return [...hits.filter((_, i) => flags[i]), ...hits.filter((_, i) => !flags[i])];
      };
      batch.forEach(({ r, h }, i) => {
        const type = kinds.get(r.id);
        if (!type) throw Error("Missing housing type");
        rows.push({ ...r, pattern: type });
        dk.push(a[i].results);
        gsearch.push(h);
        dk5.push(reorder(a[i].results));
        sql5.push(reorder(h));
        native.push(b[i].results);
      });
    }
  }
  const report = {
    unsupported,
    dk: score(rows, dk),
    gsearch: score(rows, gsearch),
    dk5: score(rows, dk5),
    sql5: score(rows, sql5),
    native: score(rows, native),
  };
  writeFileSync(".cache/housing-" + panel + "-paired-metrics.json", JSON.stringify(report));
  console.log(panel, rows.length, unsupported);
}
