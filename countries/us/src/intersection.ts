import { street } from "./parse";
import type { Read, Row } from "./forward";

/** A shared endpoint distinguishes an intersection from a grade separation. */
export async function crossings(read: Read, line: string, state: string, zip: string) {
  const roads = line.split(/\s+(?:&|AND|@)\s+/).map((x) => "R:" + street(x));
  if (!state || roads.length !== 2 || roads[0] === roads[1]) return [];
  const sides: Row[] = await read(state, roads);
  const nodes = new Map<string, Row>();
  const found = new Map<string, Row>();
  for (const road of roads) {
    for (const side of sides) {
      if (side.key !== road) continue;
      for (const [lng, lat] of [side.line[0], side.line[side.line.length - 1]]) {
        const key = lng + "," + lat;
        if (road === roads[0]) {
          nodes.set(key, side);
          continue;
        }
        const first = nodes.get(key);
        if (!first || (zip && first.zip !== zip && side.zip !== zip)) continue;
        found.set(key, {
          ...first,
          kind: "intersection",
          lat,
          lng,
          street: first.street + " & " + side.street,
          id: first.id + "/" + side.id,
        });
      }
    }
  }
  return [...found.values()];
}
