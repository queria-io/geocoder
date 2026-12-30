// Emit aggregate statistics only. Keep all inputs and per-case results local.
import { readFileSync } from "node:fs";
const report = JSON.parse(readFileSync(process.argv[2]));
console.log(
  "| Slice | n | Answered | Municipality | House | Median m | Within 100 m | Over 1 km |",
);
console.log("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
for (const [key, r] of Object.entries(report)) {
  if (!r.n || key === "BeSt") continue;
  const count = (field) => Math.round(r[field + "_all"] * r.n);
  console.log(
    "|",
    [
      key,
      r.n,
      r.answered,
      count("municipality"),
      count("house"),
      r.p50?.toFixed(1) ?? "n/a",
      count("within100"),
      count("over1000"),
    ].join(" | "),
    "|",
  );
}
