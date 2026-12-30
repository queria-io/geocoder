// A structured reference control on the same standard inputs. Local service only.
import { readFileSync } from "node:fs";
import { score, report } from "./score.mjs";
const rows = JSON.parse(readFileSync(".cache/dev.json")).filter(
  (r) => r.kind === "standard",
);
const scores = [];
const endpoint =
  "http://127.0.0.1:18888" +
  (process.env.BEST_PATH ?? "/belgianAddress/v2/addresses");
for (const r of rows) {
  const params = new URLSearchParams({
    streetName: r.street,
    houseNumber: r.house,
    postCode: r.postcode,
    municipalityName: r.city,
    status: "current",
    embed: "true",
  });
  const response = await fetch(endpoint + "?" + params, { redirect: "error" });
  if (!response.ok) throw Error("Reference status " + response.status);
  const { items } = await response.json();
  const results = [];
  for (const item of items) {
    const p = item.addressPosition?.wgs84;
    if (!p || p.lat < 49 || p.lat > 52 || p.long < 2 || p.long > 7) continue;
    const id = String(item.hasMunicipality.nisCode);
    if (!/^\d{5}$/.test(id)) throw Error("Missing municipality code");
    const region_code = id.startsWith("21")
      ? "BE-BRU"
      : /^(1|2[34]|3|4|7)/.test(id)
        ? "BE-VLG"
        : "BE-WAL";
    results.push({
      latitude: p.lat,
      longitude: p.long,
      codes: { municipality_id: id, region_code },
      coordinates_level: "address_point",
      match_level: item.houseNumber ? "house_number" : "street",
    });
  }
  scores.push(score(r, results));
}
console.log(JSON.stringify(report(scores), null, 2));
