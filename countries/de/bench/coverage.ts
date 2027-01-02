import { readFileSync } from "node:fs";
import { direct } from "./direct";
import { comparison } from "./comparison";
import { chunks } from "../../../worker/bench/csv";
import { mapLimit } from "../../../worker/src/limit";
const system = process.env.COMPARE ?? "de";
const other = system === "nominatim" ? comparison(system, "central") : null;
const rows = [];
for (const panel of process.argv.slice(2)) {
  const data = JSON.parse(
    readFileSync(".cache/charge-" + panel + ".json", "utf8"),
  );
  let answered = 0,
    house = 0,
    exactNumber = 0,
    ambiguous = 0;
  for (const group of chunks<any>(data, 25)) {
    const addresses = group.map(
      (r) => r.street + " " + r.number + ", " + r.plz + " " + r.municipality,
    );
    const results = other
      ? await mapLimit(group, 3, (r) =>
          other(
            r,
            r.street + " " + r.number + ", " + r.plz + " " + r.municipality,
          ),
        )
      : (
          await (
            await direct("http://local/v1/forward/batch", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ addresses, include: "codes", limit: 5 }),
            })
          ).json()
        ).results;
    if (results.length !== group.length) throw Error("Incomplete results");
    for (const reply of results) {
      const first = reply.results[0];
      if (!first) continue;
      answered++;
      if (first.match_level === "house_number") house++;
      if (reply.results.some((x: any) => x.match_level === "house_number"))
        exactNumber++;
      if (reply.results.length > 1) ambiguous++;
    }
  }
  rows.push({
    panel,
    n: data.length,
    answered,
    house,
    numberInFive: exactNumber,
    multipleResults: ambiguous,
  });
}
console.log(JSON.stringify({ system, rows }, null, 2));
