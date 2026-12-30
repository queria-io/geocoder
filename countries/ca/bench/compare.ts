import { readFileSync, writeFileSync } from "node:fs";
import { row, report } from "./score";
const [dataset = "dev", count = "500"] = process.argv.slice(2);
const inputs = readFileSync(".cache/" + dataset + ".jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s))
  .filter((t) => t.region === "MB")
  .slice(0, Number(count));
const rows = [];
for (const t of inputs) {
  if (rows.length && rows.length % 1000 === 0) console.error(rows.length);
  const url = new URL("http://127.0.0.1:2322/api/");
  url.searchParams.set("q", t.address);
  url.searchParams.set("limit", "5");
  const res = await fetch(url);
  if (!res.ok) throw Error("Photon " + res.status);
  const { features } = await res.json();
  rows.push(
    row(
      t,
      features.map(({ properties: p, geometry: g }: any) => ({
        city: p.city ?? "",
        returnedNumber: p.housenumber ?? "",
        region: p.countrycode === "CA" || p.countrycode === "ca" ? "MB" : "",
        latitude: g.coordinates[1],
        longitude: g.coordinates[0],
        match_level: p.housenumber ? "address" : "street",
        coordinates_level:
          p.osm_type === "NRN"
            ? "interpolated"
            : p.osm_type === "ODA" || p.osm_type === "NAR"
              ? "address"
              : p.osm_type === "BF"
                ? "blockface"
                : "unknown",
      })),
    ),
  );
}
const tag = process.argv[4] ?? dataset;
writeFileSync(
  ".cache/photon-" + tag + ".rows",
  rows.map((r) => JSON.stringify(r)).join("\n"),
);
const summary = report(rows);
writeFileSync(
  ".cache/photon-" + (process.argv[4] ?? dataset) + ".json",
  JSON.stringify(summary, null, 2),
);
console.log(summary.all);
