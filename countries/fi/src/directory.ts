import { distanceM } from "../../../worker/src/nearby";
import { parse } from "./forward";
import type { Read } from "./store";

const cities = new Map([
  ["espoo", "049"],
  ["esbo", "049"],
  ["vantaa", "092"],
  ["vanda", "092"],
]);
const sources = {
  espoo: {
    dataset: "Espoon kaupunki, Espoon osoitteet",
    url: "https://avoindata.suomi.fi/data/fi/dataset/espoon-osoitteet",
  },
  vantaa: {
    dataset: "Vantaan kaupunki, Vantaan osoiteluettelo",
    url: "https://avoindata.suomi.fi/data/fi/dataset/vantaan-osoiteluettelo",
  },
};

// A city directory locates an official address, including some unbuilt sites.
// It cannot confirm a postcode. Require the actual municipality in the query.
export async function directory(
  read: Read,
  address: string,
  codes: boolean,
  limit: number,
) {
  const q = parse(address);
  const city = q && cities.get(q.city);
  if (!city || !q) return;
  const rows = await read(["d:" + city + q.key.slice(1)]);
  if (!rows.length) return;
  const results = rows.map(([agency, id, street, house, mun, lat, lon]) => {
    const provider = city === "049" ? "espoo" : "vantaa";
    if (agency !== provider || mun !== city)
      throw Error("Inconsistent directory source");
    return {
      source_id: agency + ":" + id,
      matched_address: [
        street,
        house,
        city === "049" ? "Espoo" : "Vantaa",
      ].join(" "),
      latitude: Number(lat),
      longitude: Number(lon),
      match_level: "house_number",
      coordinates_level: "address_point",
      postal_code_match: null,
      ...(codes ? { codes: { municipality: mun } } : {}),
      source: {
        ...sources[provider],
        version: "2026-12-30",
        license: "https://creativecommons.org/licenses/by/4.0/",
        changes:
          "Selected fields, normalized keys and converted EPSG:3879 coordinates",
      },
    };
  });
  const first = results[0];
  let farthest = 0;
  for (const other of results.slice(1))
    farthest = Math.max(
      farthest,
      distanceM(
        first.latitude,
        first.longitude,
        other.latitude,
        other.longitude,
      ),
    );
  return {
    address,
    ambiguous: rows.length > 1,
    candidate_count: rows.length,
    farthest_candidate_distance: farthest,
    results: results.slice(0, limit),
  };
}
