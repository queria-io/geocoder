import { street, routeNames } from "./parse";
import { expand } from "./relax";
import type { Read, Row } from "./forward";

/** Require a shared endpoint, not a projected crossing of two polylines. */
export async function crossings(read: Read, line: string, state: string, zip: string) {
  const reference = line.replace(
    /^(?:(?:NORTH|SOUTH|EAST|WEST|NE|NW|SE|SW|N|E|S|W) (?:CORNER |COR )?OF )/,
    "",
  );
  const relative = reference !== line;
  const parts = reference
    .replace(
      /^(?:(?:NE|NW|SE|SW|N|E|S|W) (?:CORNER )?OF )?(?:INTERSECTION|JUNCTION|CORNER|INT)(?: OF)? /,
      "",
    )
    .replace(/[- ](?:NE|NW|SE|SW) CORNER$/, "")
    .replace(/ \([^()]*\)$/, "")
    .split(/\s+(?:&|AND|@|AT|\/)\s+/)
    .map(street);
  if (!state || parts.length !== 2 || parts[0] === parts[1] || parts.some((x) => !x)) return [];
  const vocabulary = zip ? (await read("LX", ["L:" + zip]))[0]?.names : undefined;
  const forms = parts.map((name) => {
    const ranked = new Map<string, number>();
    ranked.set("R:" + name, 0);
    if (vocabulary) {
      for (const alias of routeNames(name)) ranked.set("R:" + alias, 1);
      for (const [key, cost] of expand(name, vocabulary)) {
        if (cost <= 3 && !ranked.has("R:" + key)) ranked.set("R:" + key, 1 + cost);
      }
    }
    return ranked;
  });
  const sides: Row[] = await read(
    state,
    forms.flatMap((f) => [...f.keys()]),
  );
  const nodes = new Map<string, Row[]>();
  const found = new Map<string, { row: Row; cost: number }>();
  for (const [i, form] of forms.entries()) {
    for (const side of sides) {
      if (!form.has(side.key)) continue;
      for (const [lng, lat] of [side.line[0], side.line.at(-1)!]) {
        const key = lng + "," + lat;
        if (!i) {
          const bucket = nodes.get(key) ?? [];
          bucket.push(side);
          nodes.set(key, bucket);
          continue;
        }
        for (const first of nodes.get(key) ?? []) {
          if (first.key === side.key || first.id.slice(0, -1) === side.id.slice(0, -1)) continue;
          if (zip && first.zip !== zip && side.zip !== zip) continue;
          const cost = forms[0].get(first.key)! + form.get(side.key)!;
          if ((found.get(key)?.cost ?? Infinity) <= cost) continue;
          found.set(key, {
            cost,
            row: {
              ...first,
              kind: "intersection",
              lat,
              lng,
              zip: zip || first.zip,
              street: first.street + " & " + side.street,
              id: first.id + "/" + side.id,
              strategy: relative
                ? "reference_intersection"
                : cost
                  ? "shared_node_variant"
                  : "shared_node",
            },
          });
        }
      }
    }
  }
  const sorted = [...found.values()].sort(
    (a, b) => a.cost - b.cost || a.row.id.localeCompare(b.row.id),
  );
  return sorted.filter((x) => x.cost === sorted[0].cost).map((x) => x.row);
}
