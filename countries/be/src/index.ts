import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
type PostalPair = { h: string; anchor_zone: string; anchors: Point[] };
type RoadEstimate = Point & {
  source_row: number;
  source_sha256: string;
  side: "left" | "right";
  fallback: boolean;
};
import { expandedStreets, transposed } from "./spelling";
type Street = {
  shortened?: boolean;
  swapped?: boolean;
  road?: boolean;
  // Present only for groups without points. Older indexes omit the hint.
  pair_targets?: string[];
  aliases?: string[] | null;
  sr?: number | null;
  viaAlias?: boolean;
  id: string;
  r: string;
  m: string;
  z: string;
  sf: string;
  sn: string;
  sd: string;
  cf: string;
  cn: string;
  cd: string;
  pf: string;
  pn: string;
};
import { bracket, neighbor, type Point } from "./estimate";
const fold = (s: string) =>
  s
    .normalize("NFD")
    .toLowerCase()
    .replaceAll("ß", "ss")
    .replace(/[^a-z0-9]/g, "");
const pool = new WeakMap<R2Bucket, Map<string, unknown>>();
export async function open(bucket: R2Bucket) {
  const memory = pool.get(bucket) ?? new Map();
  pool.set(bucket, memory);
  const db = await createClient(search, {
    memory,
    files: async (path) => (await bucket.get(path))?.arrayBuffer() ?? null,
    range: async (path, offset, length) => {
      const body = await bucket.get(path, { range: { offset, length } });
      if (!body) throw Error("Missing block");
      return body.arrayBuffer();
    },
  });
  return async <T>(keys: string[]): Promise<T[]> =>
    keys.length
      ? (await db.entries.lookup.many([...new Set(keys)])).flatMap((row) =>
          JSON.parse(row.v),
        )
      : [];
}
type Lookup = Awaited<ReturnType<typeof open>>;
// Registry identifiers stay separate from municipal coordinate receipts.
function provenance(region: string, ids: string[], anchors = false) {
  const municipal: {
    address_id: string;
    name: string;
    source_row: number;
    source_sha256: string;
  }[] = [];
  const refs = ids.map((id) => {
    const match = /^verviers:(\d+):([a-f0-9]{64}):(.+)$/.exec(id);
    if (!match) return id;
    municipal.push({
      address_id: match[3],
      name: "Ville de Verviers",
      source_row: Number(match[1]),
      source_sha256: match[2],
    });
    return match[3];
  });
  return {
    name: "BeSt",
    region,
    ...(anchors ? { anchor_address_ids: refs } : { address_id: refs[0] }),
    ...(municipal.length ? { coordinate_sources: municipal } : {}),
  };
}
function result(s: Street, p: Point, codes: boolean, exact: boolean) {
  return {
    ...(s.shortened || s.swapped
      ? {
          spelling: {
            street_abbreviation: !!s.shortened,
            municipality_transposition: !!s.swapped,
          },
        }
      : {}),
    ...(s.viaAlias
      ? {
          locality_source: {
            name: "BeSt",
            table: "postalstreets",
            source_row: s.sr,
            kind: s.r === "BE-VLG" ? "postal_name" : "city_part",
          },
        }
      : {}),
    formatted_address: [
      s.sf || s.sn || s.sd,
      exact ? p.h : null,
      s.z,
      s.cf || s.cn || s.cd,
    ]
      .filter(Boolean)
      .join(" "),
    latitude: p.y / 1e5,
    longitude: p.x / 1e5,
    match_level: exact ? "house_number" : "street",
    coordinates_level: exact ? "address_point" : "street",
    source: provenance(s.r, [p.a]),
    ...(codes
      ? {
          codes: {
            municipality_id: s.m,
            region_code: s.r,
            postcode: s.z,
            street_id: s.id.split(":")[2],
          },
        }
      : {}),
  };
}
export async function forward(
  lookup: Lookup,
  address: string,
  codes = true,
  limit = 10,
) {
  // A comma after a leading civic number distinguishes reversed input from numeric street names.
  const text = address
    .replace(
      /^\s*(\d+[a-z+_0-9/-]*)\s*,\s*(.+(?=,\s*(?:B-)?[1-9]\d{3}\b)|[^,]+),/i,
      "$2 $1,",
    )
    .trim()
    .replace(/[,;\s]+/g, " ")
    .replace(/\s+(belgium|belgië|belgique|belgien)$/iu, "")
    .trim();
  if (/\b(postbus|boîte postale|postfach|po box)\b/iu.test(text))
    return { results: [] };
  // A box can itself have four digits. Use the last standalone postcode token.
  const postal = [...text.matchAll(/\s(?:B-)?([1-9]\d{3})(?=\s|$)/gi)].at(-1);
  // Unit words can also belong to a street name. Require a preceding civic token.
  const body = (postal ? text.slice(0, postal.index) : text).replace(
    /(\s\d[\p{L}+_0-9./-]*(?: [a-z])?)\s+(?:bus|bo[iî]te|bte|box)\s+.+$/iu,
    "$1",
  );
  const match = body.match(/^(.+)\s+(\d+[\p{L}+_0-9./-]*)(?:\s+(.+))?$/iu);
  let street = match?.[1] ?? body;
  let city = fold(
    postal ? text.slice(postal.index + postal[0].length) : (match?.[3] ?? ""),
  );
  // Before a postcode, keep unmatched suffixes as part of the civic number.
  // Only an explicit box marker above can discard unit text.
  let house = (
    postal && match?.[3] ? match[2] + " " + match[3] : match?.[2]
  )?.toLowerCase();
  let nameRows: Street[] = [];
  const findStreets = async (name: string, noPostal = false) => {
    const original = fold(name);
    const expansions =
      house && (postal || city) ? expandedStreets(name).map(fold) : [];
    const keys = [original, ...expansions].map((v) => "n" + v);
    const direct: Street[] = [],
      alternatives: Street[] = [],
      corrections: Street[] = [];
    nameRows = await lookup<Street>(keys);
    for (const s of nameRows) {
      if (!noPostal && postal && s.z !== postal[1]) continue;
      const shorter =
        expansions.length > 0 &&
        ![s.sf, s.sn, s.sd].some((v) => v && fold(v) === original);
      const candidate = shorter ? { ...s, shortened: true } : s;
      if (
        !city ||
        [s.cn, s.cf, s.cd, s.pn, s.pf].some((n) => n && fold(n) === city)
      )
        direct.push(candidate);
      else if (s.aliases?.includes(city))
        alternatives.push({ ...candidate, viaAlias: true });
      else if (
        !noPostal &&
        postal &&
        house &&
        [s.cn, s.cf, s.cd].some((n) => n && transposed(city, fold(n)))
      )
        corrections.push({ ...candidate, swapped: true });
    }
    const matched =
      direct.length || alternatives.length
        ? [...direct, ...alternatives]
        : corrections;
    // Never let a transformed name displace an equally localized literal one.
    return expansions.length && matched.some((s) => !s.shortened)
      ? matched.filter((s) => !s.shortened)
      : matched;
  };
  let streets = await findStreets(street);
  // Prefer a registered numeric street. Otherwise try a compound number.
  if (!streets.length && postal && house) {
    const compound = street.match(/^(.+) (\d+[\p{L}+_0-9./-]*(?: [a-z]+)?)$/iu);
    if (compound) {
      street = compound[1];
      house = compound[2].toLowerCase() + " " + house;
      streets = await findStreets(street);
    }
  }
  // A year in a street name or a four-digit civic number may precede
  // the comma. Require an exact site before accepting that interpretation.
  let requireSite = false;
  if (!streets.length && postal && !/B-/i.test(postal[0])) {
    const separated = address
      .trim()
      .match(/^([^,;]+)\s+(\d+[a-z+_0-9./-]*)[,;]\s*([^,;\d]+)$/i);
    if (separated && (!match || separated[2] !== postal[1])) {
      street = separated[1];
      house = separated[2].toLowerCase();
      city = fold(separated[3]);
      if (city) {
        streets = await findStreets(street, true);
        requireSite = true;
      }
    }
  }
  // Keep real spelling distinctions when folding collides locally.
  const spelling = (v: string) =>
    v
      .normalize("NFC")
      .toLowerCase()
      .replace(/[,;\s]+/g, " ")
      .trim();
  if (streets.length > 1 && (postal || city)) {
    const written = spelling(street);
    const literal = streets.filter((s) =>
      [s.sn, s.sf, s.sd].some((n) => n && spelling(n) === written),
    );
    if (literal.length)
      streets = streets.filter(
        (s) =>
          literal.includes(s) ||
          !literal.some((x) => x.m === s.m && x.z === s.z),
      );
  }
  // Multiple postal names on a single street group are not separate candidates.
  const unique = new Map<string, Street>();
  for (const s of streets) if (!unique.has(s.id)) unique.set(s.id, s);
  const groups = [...unique.values()];
  const candidates = groups.slice(0, 20);
  const hits = (
    await Promise.all(
      candidates.map(async (s) => {
        const points =
          s.pair_targets === undefined ? await lookup<Point>(["p" + s.id]) : [];

        const exact = points.find((p) => p.h.toLowerCase() === house);
        if (!exact && (requireSite || s.swapped || s.shortened)) return null;
        if (!exact && house && groups.length === 1 && (postal || city)) {
          // A separate SDB key contains only registered missing targets.
          // Never expose a neighboring zone as a candidate or an exact site.
          let pair: PostalPair | undefined;
          if (
            !points.length &&
            (s.pair_targets === undefined || s.pair_targets.includes(house)) &&
            postal &&
            s.r === "BE-WAL" &&
            /^[1-9]\d{0,5}$/.test(house) &&
            nameRows.some(
              (row) =>
                row.z !== s.z && row.id.slice(0, -4) === s.id.slice(0, -4),
            )
          ) {
            pair = (await lookup<PostalPair>(["x" + s.id])).find(
              (row) => row.h === house,
            );
          }
          const evidence = pair?.anchors ?? points;
          const estimate = bracket(evidence, house);
          if (estimate) {
            const { anchor_address_ids, latitude, longitude } = estimate;
            return {
              ...result(s, evidence[0], codes, false),
              latitude,
              longitude,
              coordinates_level: "interpolation",
              source: {
                ...provenance(s.r, anchor_address_ids, true),
                ...(pair ? { anchor_postcode: pair.anchor_zone } : {}),
              },
            };
          }
          if (s.road && /^[1-9]\d*$/.test(house)) {
            const section = (await lookup<RoadEstimate>(["r" + s.id])).find(
              (p) => p.h === house,
            );
            if (section) {
              const { source_row, source_sha256, side, fallback } = section;
              return {
                ...result(s, section, codes, false),
                coordinates_level: fallback ? "street" : "interpolation",
                source: {
                  name: "BeSt",
                  region: s.r,
                  address_id: section.a,
                  road_section: {
                    name: "Ville de Namur",
                    source_row,
                    source_sha256,
                    side,
                    method: fallback ? "midpoint" : "range",
                  },
                },
              };
            }
          }
        }
        if (!points.length) return null;
        return result(
          s,
          exact ??
            (house && groups.length === 1 && (postal || city)
              ? neighbor(points, house)
              : undefined) ??
            points[Math.floor(points.length / 2)],
          codes,
          !!exact,
        );
      }),
    )
  ).filter((h) => h !== null);
  const full = hits.filter((h) => h.match_level === "house_number");
  const list = full.length ? full : hits;
  return {
    results: list.slice(0, limit),
    ambiguous: list.length > 1 || groups.length > 20,
    truncated: groups.length > 20 || list.length > limit,
  };
}
async function reverse(
  lookup: Lookup,
  latitude: number,
  longitude: number,
  codes: boolean,
  limit: number,
) {
  // At Belgian latitudes a 0.005 degree cell spans at least 340 m in each direction.
  const keys: string[] = [];
  for (const dy of [-1, 0, 1])
    for (const dx of [-1, 0, 1])
      keys.push(
        "g" +
          (Math.floor(latitude * 200) + dy) +
          ":" +
          (Math.floor(longitude * 200) + dx),
      );
  const meters = (p: Point) =>
    Math.hypot(
      (p.y / 1e5 - latitude) * 111195,
      (p.x / 1e5 - longitude) * 111195 * Math.cos((latitude * Math.PI) / 180),
    );
  const nearest = (await lookup<Point & { id: string }>(keys))
    .map((p) => ({ p, d: meters(p) }))
    .filter((x) => x.d <= 300)
    .sort((a, b) => a.d - b.d || a.p.id.localeCompare(b.p.id))
    .slice(0, limit);
  const info = new Map(
    (await lookup<Street>(nearest.map((x) => "s" + x.p.id))).map((s) => [
      s.id,
      s,
    ]),
  );
  return {
    results: nearest.map(({ p, d }) => ({
      ...result(info.get(p.id)!, p, codes, true),
      distance: Math.round(d),
    })),
    ambiguous: nearest.length > 1 && nearest[0].d === nearest[1].d,
  };
}
async function suggest(
  lookup: Lookup,
  address: string,
  codes: boolean,
  limit: number,
) {
  const prefix = fold(address);
  const names = (await lookup<string>(["a" + prefix.slice(0, 4)]))
    .filter((n) => n.startsWith(prefix))
    .slice(0, limit);
  const streets = await lookup<Street>(names.map((n) => "n" + n));
  const unique = [...new Map(streets.map((s) => [s.id, s])).values()].slice(
    0,
    limit,
  );
  return {
    results: unique.map((s) => ({
      formatted_address: [
        [s.sf, s.sn, s.sd].find((n) => n && fold(n).startsWith(prefix)),
        s.z,
        s.cf || s.cn || s.cd,
      ].join(" "),
      source: { name: "BeSt", region: s.r, street_id: s.id.split(":")[2] },
      match_level: "street",
      coordinates_level: null,
      ...(codes
        ? { codes: { region_code: s.r, municipality_id: s.m, postcode: s.z } }
        : {}),
    })),
    ambiguous: streets.length > 1,
  };
}
const valid = (x: unknown): x is string =>
  typeof x === "string" && !!x.trim() && x.length <= 300;
export default {
  async fetch(req: Request, env: { INDEX: R2Bucket }) {
    const url = new URL(req.url),
      q = url.searchParams,
      path = url.pathname;
    const limit = Number(q.get("limit") ?? 10),
      codes = q.get("include") === "codes";
    const fail = (error: string, status = 400) =>
      Response.json({ error }, { status });
    if (!Number.isInteger(limit) || limit < 1 || limit > 20)
      return fail("Invalid limit");
    if (
      ![
        "/v1/forward",
        "/v1/forward/batch",
        "/v1/reverse",
        "/v1/autocomplete",
      ].includes(path)
    )
      return fail("Not found", 404);
    const batch = path.endsWith("/batch");
    if (req.method !== (batch ? "POST" : "GET"))
      return fail("Method not allowed", 405);
    if (batch) {
      if (Number(req.headers.get("content-length")) > 200000)
        return fail("Body too large", 413);
      const payload = await req
        .json<{ addresses?: unknown }>()
        .catch(() => null);
      const items = payload?.addresses;
      if (
        !Array.isArray(items) ||
        !items.length ||
        items.length > 100 ||
        !items.every(valid)
      )
        return fail("Invalid addresses");
      const lookup = await open(env.INDEX);
      const results = [];
      for (let i = 0; i < items.length; i += 4)
        results.push(
          ...(await Promise.all(
            items.slice(i, i + 4).map((a) => forward(lookup, a, codes, limit)),
          )),
        );
      return Response.json({ results });
    }
    if (path.endsWith("/reverse")) {
      const lat = Number(q.get("latitude")),
        lon = Number(q.get("longitude"));
      if (!(lat >= 49 && lat <= 52 && lon >= 2 && lon <= 7))
        return fail("Invalid coordinates");
      return Response.json(
        await reverse(await open(env.INDEX), lat, lon, codes, limit),
      );
    }
    const address = q.get("address");
    if (!valid(address)) return fail("Invalid address");
    if (path.endsWith("/autocomplete") && fold(address).length < 4)
      return fail("Enter at least four letters or digits");
    return Response.json(
      await (path.endsWith("/autocomplete") ? suggest : forward)(
        await open(env.INDEX),
        address,
        codes,
        limit,
      ),
    );
  },
};
