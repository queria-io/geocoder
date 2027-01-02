import { distanceM } from "../../../worker/src/nearby";
export type Site = [
  number,
  string,
  string,
  string | null,
  string | null,
  string | null,
  number,
  number,
];
export type Read = (keys: string[]) => Promise<Site[]>;
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const types: Record<string, string> = {
  street: "st",
  road: "rd",
  avenue: "ave",
  drive: "dr",
  place: "pl",
  crescent: "cres",
  terrace: "tce",
  lane: "ln",
  highway: "hwy",
  parade: "pde",
  close: "cl",
  court: "ct",
  boulevard: "blvd",
};
function result(s: Site, codes: boolean, ambiguous: boolean) {
  const [id, num, road, suburb, city, area, latitude, longitude] = s;
  return {
    full_address: [num + " " + road, suburb, city].filter(Boolean).join(", "),
    latitude,
    longitude,
    area,
    match_level: "residence_number",
    coordinates_level: "address_point",
    ambiguous,
    source_id: id,
    ...(codes ? { codes: { address_id: id } } : {}),
  };
}
type Point = ReturnType<typeof result>;
type Match = (
  | Point
  | (Omit<Point, "source_id"> & { source_ids: number[]; source_id: undefined })
) & { number_variant?: string; road_variant?: string; area_variant?: string; road_id?: number; locality_id?: number };
export async function forward(
  read: Read,
  text: string,
  limit: number,
  codes: boolean,
  complete = false,
): Promise<Match[]> {
  const clean = text
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[,\s]+(?:new zealand|nz)$/, "")
    .replace(/[,\s]+\d{4}$/, "")
    .replace(/\s*([/–-])\s*/g, (_, x) => (x === "–" ? "-" : x))
    .replace(/^(?:unit|flat|apt|apartment)\s+([a-z0-9]+)[,\s]+(?=\d)/, "$1/")
    .replace(/\b(?:r\.?d\.?)\s*\d+[a-z]?\b/g, " ");
  const parsed = clean.match(/^((?:[a-z0-9]+\/)?\d+[a-z]?(?:-\d+[a-z]?)?)\s+(.+)$/);
  if (!parsed) return [];
  const [, number, rawRoad] = parsed;
  // Resolve a route abbreviation before computing the four-character SDB key.
  // Only a numeric route at the start of the road field can take this path.
  const body = rawRoad.replace(/^s\.?\s*h\.?\s*(?=\d{1,3}[a-z]?(?:[,\s]|$))/, "state highway ");
  const input = fold(body);
  if (!input) return [];
  const key = (n: string) => "n" + n + ":" + input.slice(0, 4);
  // A street line can already end in town before a separate locality field.
  const fields = !complete && body.includes(",") ? body.split(",").map(fold) : [];
  const sites = await read([key(number)]);
  const rank = (candidates: Site[], query = input) =>
    candidates
      .map((s) => {
        const [, , road, suburb, city, area] = s;
        const names = [
          fold(road),
          fold(
            road.replace(/\b[a-z]+\b/gi, (w, i) =>
              i > 0 && Object.hasOwn(types, w.toLowerCase()) ? types[w.toLowerCase()] : w,
            ),
          ),
        ];
        const local = fold(suburb ?? ""),
          town = fold(city ?? ""),
          ta = fold(area ?? "");
        const tails = [local + town, local, town, ta, town + ta, local + ta, local + town + ta, ""];
        let score = 0;
        for (const name of names) {
          if (complete && tails.some((t) => (name + t).startsWith(query))) score = 1;
          // Only accept all three registered labels on the same literal site.
          if (query === input && candidates === sites && fields.length === 3 &&
              town && local && ta && fields[0] === name + town &&
              fields[1] === local && fields[2] === ta)
            score = Math.max(score, 1);
          if (!query.startsWith(name)) continue;
          const tail = query.slice(name.length);
          if (tails.includes(tail)) score = Math.max(score, tail ? 4 : 2);
          // A district stem alone is insufficient. Require the entire authority too.
          if (!complete && area?.endsWith(" District") && tail === ta.slice(0, -8) + ta)
            score = Math.max(score, 3);
        }
        return { s, score };
      })
      .filter((x) => x.score)
      .sort((a, b) => b.score - a.score || a.s[0] - b.s[0]);
  const scored = rank(sites);
  const spacedUnit = /^\s*\d+\s+[-–]\s+\d/.test(text);
  if (!scored.length && !complete) {
    // Preserve field boundaries. Never guess a missing authority or direction.
    if ((fields.length === 2 || fields.length === 3) && fields.every(Boolean)) {
      const road = fields[0], area = fields.at(-1)!;
      const place = fields.length === 3 ? fields[1] : undefined;
      const keys = ["tR" + road + ":" + area];
      const candidates = place ? sites.filter((s) =>
        s[3] && fold(s[2]) === road && fold(s[5] ?? "") === area,
      ) : [];
      const aliases = new Set(candidates.map((s) => "tL" + place + ":" + area + ":" + fold(s[3]!)));
      const hints = (await read([...keys, ...aliases])).filter((h) => fold(h[5] ?? "") === area);
      // Multiple places can share an additional name. Require one supported site.
      const supported = candidates.flatMap((site) =>
        hints.filter((h) => h[1] === "locality" && h[3] === site[3]).map((hint) => ({ site, hint })),
      );
      if (supported.length === 1) {
        const [{ site, hint }] = supported;
        return [{ ...result(site, codes, false), area_variant: "additional_name", locality_id: hint[0] }];
      }
      const roads = hints.filter((h) => h[1] === "road");
      if (roads.length) {
        const prefix = fold(roads[0][2]).slice(0, 4);
        const candidates = input.slice(0, 4) === prefix
          ? sites : await read(["n" + number + ":" + prefix]);
        const matches = roads.flatMap((hint) =>
          candidates.filter((s) =>
            fold(s[2]) === fold(hint[2]) && fold(s[5] ?? "") === area &&
            (!place || hint[3] === null || hint[3] === (s[3] ?? "")) &&
            (!place || fold(s[3] ?? "") === place || fold(s[4] ?? "") === place),
          ).map((s) => ({ s, hint })),
        );
        if (matches.length === 1) {
          const [{ s, hint }] = matches;
          return [{ ...result(s, codes, false), road_variant: "road_name_body", road_id: hint[0] }];
        }
      }
    }
    // Some rating rolls annotate a road with its status or route section.
    // Reuse the literal candidates and require explicit place evidence.
    const plain = body.replace(/\s+\((pvt|sh\s*\d+[a-z]?)\)(?:\s+\([a-z]+-[a-z]+\))?(?=,|\s|$)/, "");
    if (plain !== body) {
      const matches = rank(sites, fold(plain)).filter((x) => x.score === 4);
      if (matches.length === 1)
        return [{ ...result(matches[0].s, codes, false), road_variant: "annotation" }];
    }
    // Only retry separated unit and suffix tokens after literal evidence failed.
    // Keep a compact dash as a range. A spaced dash can also separate a unit.
    const suffix = body.match(/^([a-z])\s+(.+)$/);
    const alternative = spacedUnit ? number.replace("-", "/") : number;
    if (alternative !== number || (suffix && /\d$/.test(number))) {
      const adjusted = alternative + (suffix?.[1] ?? "") + " " + (suffix?.[2] ?? body);
      const hits = await forward(read, adjusted, limit, codes);
      if (hits.length)
        return hits.map((hit) => ({
          ...hit,
          number_variant: spacedUnit ? "unit_separator" : "separated_suffix",
        }));
    }
    // A street type can itself be the road name. Only expand before another type.
    const [first, second] = body.split(/\s+/);
    const expansion = Object.keys(types).find((k) => types[k] === first);
    if (expansion && Object.values(types).includes(second)) {
      return forward(read, number + " " + expansion + body.slice(first.length), limit, codes);
    }
  }
  // Use the two literal endpoints for a range, or same-parity neighbours
  // for a missing civic number. A spaced dash can also separate a unit.
  const range = number.match(/^(\d+)-(\d+)$/);
  if (!scored.length && !complete && (/^\d+$/.test(number) || range)) {
    const lower = range ? range[1] : String(Number(number) - 2),
      upper = range ? range[2] : String(Number(number) + 2);
    const nearby = rank(await read([key(lower), key(upper)])).filter((x) => x.score === 4);
    if (
      range &&
      spacedUnit &&
      nearby.length === 1 &&
      nearby[0].s[1] === upper
    ) {
      // Only the parent is supported. Keep the ambiguity visible.
      return [{ ...result(nearby[0].s, codes, true), number_variant: "parent_number" }];
    }
    if (range && !(Number(lower) > 0 && Number(upper) > Number(lower) &&
        (Number(upper) - Number(lower)) % 2 === 0)) return [];
    if (nearby.length === 2) {
      const [a, b] = nearby.map((x) => x.s).sort((a, b) => Number(a[1]) - Number(b[1]));
      if (
        a[1] === lower &&
        b[1] === upper &&
        a[2] === b[2] &&
        a[3] === b[3] &&
        (!range || (a[3] && a[5] && a[4] === b[4])) &&
        a[5] === b[5] &&
        distanceM(a[6], a[7], b[6], b[7]) <= 200
      ) {
        const site: Site = [
          0,
          number,
          a[2],
          a[3],
          a[4],
          a[5],
          (a[6] + b[6]) / 2,
          (a[7] + b[7]) / 2,
        ];
        return [
          {
            ...result(site, false, false),
            match_level: "street",
            coordinates_level: "interpolated",
            source_id: undefined,
            source_ids: [a[0], b[0]],
            ...(range ? { number_variant: "range_midpoint" } : {}),
          },
        ];
      }
    }
  }
  const ties = scored.filter((x) => x.score === scored[0].score);
  // With only a common town, prefer the site nearer its registered address median.
  if (!complete && ties.length > 1 && ties[0].score === 4) {
    const town = ties[0].s[4],
      area = ties[0].s[5];
    if (town && ties.every((x) => x.s[4] === town && x.s[5] === area)) {
      const center = (await read(["t" + fold(town)])).find((s) => s[5] === area);
      if (center) {
        const distance = (s: Site) => distanceM(center[6], center[7], s[6], s[7]);
        ties.sort((a, b) => distance(a.s) - distance(b.s));
      }
    }
  }
  // A comma-delimited locality is more specific than a town covering several suburbs.
  // Retain every tied point and preserve the previous order within each tier.
  if (!complete && ties.length > 1) {
    if (fields.length === 3 && fields[1] && fields[2]) {
      const specific = (s: Site) =>
        Number(fold(s[3] ?? "") === fields[1] && fold(s[5] ?? "") === fields[2]);
      ties.sort((a, b) => specific(b.s) - specific(a.s));
    }
  }
  return ties.slice(0, limit).map((x) => {
    const hit = { ...result(x.s, codes, ties.length > 1), ...(x.score === 3 ? { area_variant: "repeated_district" } : {}) };
    if (!complete && x.score === 1) hit.area_variant = "town_before_locality";
    return body === rawRoad ? hit : { ...hit, road_variant: "state_highway" };
  });
}
export async function reverse(read: Read, lat: number, lon: number, limit: number, codes: boolean) {
  const keys: string[] = [];
  for (const i of [-1, 0, 1])
    for (const j of [-1, 0, 1])
      keys.push("g" + (Math.floor(lat / 0.003) + i) + ":" + (Math.floor(lon / 0.003) + j));
  const sites = (await read(keys))
    .map((s) => ({ s, d: distanceM(lat, lon, s[6], s[7]) }))
    .filter((x) => x.d <= 150)
    .sort((a, b) => a.d - b.d || a.s[0] - b.s[0]);
  return sites
    .slice(0, limit)
    .map(({ s, d }) => ({ ...result(s, codes, sites[1]?.d === sites[0]?.d), distance: d }));
}
