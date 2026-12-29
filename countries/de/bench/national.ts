import { readFileSync } from "node:fs";
import { direct } from "./direct";
import { chunks } from "../../../worker/bench/csv";
const samples = JSON.parse(readFileSync(".cache/postal.json", "utf8"));
const summary: Record<string, number[]> = {};
for (const batch of chunks<any>(samples, 25)) {
  const r = await direct("http://local/v1/forward/batch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      addresses: batch.map((x) => x.plz + " " + x.locality),
      limit: 5,
    }),
  });
  if (!r.ok) throw Error("Batch failed");
  const { results } = await r.json();
  batch.forEach((x, i) => {
    const counts = (summary[x.state] ??= [0, 0, 0, 0]);
    const items = results[i].results;
    counts[0]++;
    counts[1] += Number(items.length > 0);
    counts[2] += Number(items[0]?.source_id === "DE:" + x.source_row);
    counts[3] += Number(
      items.some((y: any) => y.source_id === "DE:" + x.source_row),
    );
  });
}
console.log(JSON.stringify(summary));
