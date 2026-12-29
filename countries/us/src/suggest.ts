import { createClient } from "static-db-builder/client";
import { search } from "../suggest/src/sdb.generated";
import { io, type Bucket } from "./store";
import { clean, parse } from "./parse";
import { openAreas } from "./geography";

export async function suggestions(bucket: Bucket, address: string, limit: number, codes: boolean) {
  const parsed = parse(address);
  const text = parsed.house ? parsed.line.slice(parsed.house.length + 1) : parsed.line;
  if (!text) return [];
  const db = await createClient(search, io(bucket, "suggest"));
  const [places, streets] = await Promise.all([
    parsed.house ? [] : (await openAreas(bucket)).names.suggest(clean(address), { limit }),
    text.length < 3
      ? []
      : parsed.st
        ? db.streets.byState(parsed.st + " " + text, { limit })
        : db.streets.names(text, { limit }),
  ]);
  const labels = places.map((x) => ({
    address: x.name,
    match_level: x.kind,
    ...(codes
      ? {
          codes:
            x.kind === "place"
              ? { place_geoid: x.id, state_geoid: x.id.slice(0, 2) }
              : { zcta: x.id },
        }
      : {}),
  }));
  const roads = streets.map((x) => ({
    address: [parsed.house, x.name].filter(Boolean).join(" ") + ", " + x.st,
    match_level: "street",
    evidence: { source: x.layer, id: x.id },
    ...(codes ? { codes: { state: x.st } } : {}),
  }));
  return [...labels, ...roads].slice(0, limit);
}
