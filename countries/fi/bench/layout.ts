// Compare two SDB layouts using the development split only.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { local } from "./store";
import { forward, norm } from "../src/forward";

const file = readFileSync(".cache/dev.jsonl");
const roots = process.argv.slice(2);
if (roots.length !== 2) throw Error("Expected reference and trial index roots");
const stats = roots.map(() => ({ reads: 0, bytes: 0, largest: 0 }));
const stores = roots.map((root, i) =>
  local(root, (n) => {
    const s = stats[i];
    s.reads++;
    s.bytes += n;
    s.largest = Math.max(s.largest, n);
  }),
);
const panel = file
  .toString()
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const totals: Record<string, unknown> = {};
async function compare(
  kind: string,
  count: number,
  run: (read: ReturnType<typeof local>, t: any, i: number) => Promise<unknown>,
) {
  for (const s of stats) s.reads = s.bytes = s.largest = 0;
  for (let i = 0; i < count; i++) {
    const a = await run(stores[0], panel[i], i);
    const b = await run(stores[1], panel[i], i);
    if (JSON.stringify(a) !== JSON.stringify(b))
      throw Error("Mismatch in " + kind + " at row " + i);
  }
  totals[kind] = { equal: count, io: structuredClone(stats) };
}
async function main() {
  const sample = Math.min(200, panel.length);
  await compare("forward", panel.length, (read, t) =>
    forward(
      read,
      [t.street, t.house, t.postal, t.locality].filter(Boolean).join(" "),
      true,
      20,
      false,
    ),
  );
  await compare("street", sample, (read, t) =>
    forward(
      read,
      [t.street, "999999999", t.postal, t.locality].filter(Boolean).join(" "),
      true,
      20,
      true,
    ),
  );
  await compare("locality", sample, (read, t) =>
    forward(
      read,
      [t.street, t.house, "00000", t.locality].filter(Boolean).join(" "),
      true,
      20,
      "locality",
    ),
  );
  await compare("reverse_rows", sample, (read, t) => {
    const cells = [];
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++)
        cells.push(
          "g:" +
            (Math.floor(t.lat * 200) + y) +
            ":" +
            (Math.floor(t.lng * 100) + x),
        );
    return read(cells);
  });
  await compare("suggestion_rows", sample, (read, t) =>
    read(["s:" + norm(t.street).slice(0, 4)]),
  );
  console.log(
    JSON.stringify(
      { sha256: createHash("sha256").update(file).digest("hex"), totals },
      null,
      2,
    ),
  );
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
