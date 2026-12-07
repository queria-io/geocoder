// Send Wikidata addresses to a local geocoder and save the first result per address.
import { readFileSync, writeFileSync } from "node:fs";
import { chunks, parseCsv } from "../csv";

const [, , csv, out] = process.argv;
const BASE = process.env.BASE ?? "http://127.0.0.1:8787";
const LANES = Number(process.env.LANES ?? 4);
const rows = parseCsv(readFileSync(csv, "utf8")).slice(1);
const batches = chunks(rows, 25);

const post = async (addresses: string[], tries = 3): Promise<unknown[]> => {
  const r = await fetch(`${BASE}/v1/forward/batch`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ addresses, include: process.env.INCLUDE ?? "codes,ids" }),
    signal: AbortSignal.timeout(120_000),
  }).catch((e: Error) => e);
  if (r instanceof Error || !r.ok) {
    if (tries === 0)
      return addresses.map(() => ({ error: String(r instanceof Error ? r : r.status) }));
    await new Promise((s) => setTimeout(s, 3000));
    return post(addresses, tries - 1);
  }
  const body = (await r.json()) as { results: { results: unknown[] }[] };
  return body.results.map((x) => x.results[0] ?? null);
};

const done: unknown[][] = [];
const cursor = { i: 0 };
const lane = async (): Promise<void> => {
  const i = cursor.i++;
  if (i >= batches.length) return;
  done[i] = await post(batches[i].map(([, a]) => a));
  if (i % 200 === 0) process.stderr.write(`${i}/${batches.length}\n`);
  return lane();
};
await Promise.all(Array.from({ length: LANES }, lane));
const answers = done.flat();
writeFileSync(
  out,
  rows.map(([id, address], i) => JSON.stringify({ id, address, a: answers[i] })).join("\n"),
);
