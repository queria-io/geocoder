import {
  apiApp,
  reject,
  rows,
  type ApiBindings,
} from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import { distanceM } from "../../../worker/src/nearby";
import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
import sources from "../sources.json";
type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
type Env = ApiBindings & { INDEX: Bucket };
type Row = [
  string,
  string,
  string,
  string | null,
  number,
  number,
  string?,
  string?,
  string?,
];
const memory = new WeakMap<Bucket, Map<string, unknown>>();
function reader(bucket: Bucket) {
  let cache = memory.get(bucket);
  if (!cache) {
    cache = new Map();
    memory.set(bucket, cache);
  }
  const client = createClient(search, {
    memory: cache,
    files: async (path) => (await bucket.get(path))?.arrayBuffer() ?? null,
    range: async (path, offset, length) => {
      const r = await bucket.get(path, { range: { offset, length } });
      if (!r) throw Error("Missing data");
      return r.arrayBuffer();
    },
  });
  return async (keys: string[]): Promise<Row[]> =>
    (await (await client).entries.lookup.many(keys)).map((r) =>
      JSON.parse(r.v),
    );
}
const credit = {
  DE: "GeoNames https://www.geonames.org/ CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ modified",
  BB:
    "© GeoBasis-DE/LGB, dl-de/by-2-0, Daten geändert. https://www.govdata.de/dl-de/by-2-0 " +
    sources.BB.provider,
  BW: "Datenquelle: LGL, www.lgl-bw.de, dl-de/by-2-0 https://www.govdata.de/dl-de/by-2-0 geändert",
  BE: "Geoportal Berlin / Hauskoordinaten Berlin, DL-DE Zero 2.0",
};
function format(
  [state, id, city, plz, latitude, longitude, street, number, quality]: Row,
  codes: boolean,
) {
  const estimate = quality === "I" || quality === "F";
  const origin = street ? state : "DE";
  if (!Object.hasOwn(sources, origin)) throw Error("Unknown source");
  const meta = sources[origin as keyof typeof sources];
  const notice =
    "attribution" in meta
      ? meta.attribution
      : credit[origin as keyof typeof credit];
  return {
    matched_address: [
      street && street + " " + number,
      [plz, city].filter(Boolean).join(" "),
    ]
      .filter(Boolean)
      .join(", "),
    municipality: street && quality !== "D" ? city : null,
    ...(quality === "D" ? { cadastral_district: city } : {}),
    latitude,
    longitude,
    match_level: estimate
      ? "street"
      : street
        ? "house_number"
        : "postal_locality",
    coordinates_level: estimate
      ? quality === "I"
        ? "interpolated"
        : "address_cluster"
      : street
        ? quality === "A" || quality === "G"
          ? "building"
          : quality === "P" || quality === "D"
            ? "address_point"
            : "parcel"
        : "postal_locality",
    source_id: origin + ":" + (estimate ? quality + ":" : "") + id,
    ...(estimate
      ? {
          estimated: true,
          support_ids: id.split(",").map((oid) => origin + ":" + oid),
        }
      : {}),
    source: {
      dataset: origin,
      version: meta.sha256,
      attribution: notice + " " + meta.url,
      ...("boundaries" in meta
        ? {
            boundary_version: meta.boundaries.sha256,
            boundary_attribution: meta.boundaries.attribution,
          }
        : {}),
      ...("crs_note" in meta ? { coordinate_note: meta.crs_note } : {}),
    },
    ...(codes ? { codes: { state, postal_code: plz } } : {}),
  };
}
export function norm(s: string) {
  return s
    .normalize("NFC")
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .replace(/[^a-z0-9]/g, "");
}
export function parse(input: string) {
  let s = input
    .trim()
    .replace(/,?\s+(?:Deutschland|Germany)$/i, "")
    .replace(/,\s*(?:Wohnung|Whg\.|Etage)\s+.*$/i, "");
  if (/\bpostfach\b/i.test(s)) return null;
  // Split only a complete number at a street boundary. Leave grid labels,
  // numbered routes and dates intact until the regular parser handles them.
  s = s.replace(
    /^([^,]*?(?:\sNr\.?|\sHausnummer|straße|strasse|str\.?|weg|platz|allee|gasse|ring|damm|ufer|stieg|chaussee|markt|wall|graben|pfad|höhe|kamp|deich|steig|promenade|kai|berg|grund|garten|park|brücke|feld|hain|hof|anger|hang|rain|tor|gang|winkel|twiete|koppel|reihe|gründe))(\d{1,4}(?:\s?[a-z])?(?:[-/]\d+[a-z]?)?)(?=,|\s+(?:DE?-)?\d{5}\s)/iu,
    "$1 $2",
  );
  // Inverted order requires a comma boundary. Keep numbered street names intact.
  const inverted = s.match(/^(\d{1,4}[a-z]?)\s+([\p{L}][^,]*?),\s*(.+)$/iu);
  if (inverted && !/\s\d+[a-z]?$/i.test(inverted[2])) {
    s = inverted[2] + " " + inverted[1] + ", " + inverted[3];
  }
  const zip = s.match(/(?:^|[\s,])(?:DE?-)?(\d{5})(?:\s+|$)/i);
  const tail = zip ? s.slice((zip.index ?? 0) + zip[0].length) : "";
  const line = zip ? s.slice(0, zip.index).replace(/,\s*$/, "") : s;
  const house = line.match(
    /^(.+)\s+(\d+(?:\s?[a-z])?(?:[-/]\d+[a-z]?)?)(?:,\s*|\s+)(.+)$/i,
  );
  const end = zip
    ? line.match(/^(.+)\s+(\d+(?:\s?[a-z])?(?:[-/]\d+[a-z]?)?)$/i)
    : house;
  const marker = end?.[1].match(/^(.+?)\s+(?:Nr\.?|Hausnummer)$/iu);
  const place = zip ? tail : (house?.[3] ?? s);
  const city = norm(
    place.replace(
      /,\s*(Stadt|Flecken|Landeshauptstadt|Hansestadt|Klosterflecken|Nordseebad|Inselgemeinde)$/i,
      "",
    ),
  );
  return {
    city,
    zip: zip?.[1],
    markerStreet: marker
      ? norm(marker[1]).replace(/str$/, "strasse")
      : undefined,
    street: end ? norm(end[1]).replace(/str$/, "strasse") : null,
    number: end?.[2].replace(/\s/g, "").toLowerCase(),
    hasLine: zip ? !!line : !!house,
  };
}
function checked(s: unknown) {
  if (typeof s !== "string" || !s.trim() || s.length > 250)
    return reject("invalid_request", "Pass 1 to 250 characters");
  return s;
}
function engine(env: Env, p: Record<string, unknown>) {
  const limit = Number(p.limit ?? 1);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (p.include !== undefined && p.include !== "codes") ||
    (p.fallback !== undefined &&
      p.fallback !== "area" &&
      p.fallback !== "street")
  )
    return reject("invalid_request", "Invalid options");
  const read = reader(env.INDEX);
  const postal = new Map<string, Promise<Row[]>>();
  const byPlace = (key: string) => {
    const pending = postal.get(key) ?? read([key]);
    postal.set(key, pending);
    return pending;
  };
  const result = (list: Row[]) => ({
    ambiguous: list.length > 1,
    candidate_count: list.length,
    results: list.slice(0, limit).map((x) => format(x, p.include === "codes")),
  });
  return {
    async forward(address: string) {
      const q = parse(address);
      if (!q) return result([]);
      if (q.street && q.city) {
        const [literal, names, alternate] = await Promise.all([
          read(["h:" + q.city + ":" + q.street + ":" + q.number]),
          q.zip ? Promise.resolve([]) : byPlace("c:" + q.city),
          q.markerStreet
            ? read(["h:" + q.city + ":" + q.markerStreet + ":" + q.number])
            : Promise.resolve([]),
        ]);
        // Some official street names end in "Nr.". A literal candidate
        // (even with a conflicting postcode) blocks reinterpretation.
        const street =
          !literal.length && q.markerStreet ? q.markerStreet : q.street;
        const matches = literal.length ? literal : alternate;
        let points = matches.filter(
          (x) =>
            x[7]?.replace(/\s/g, "").toLowerCase() === q.number &&
            (!q.zip || !x[3] || x[3] === q.zip),
        );
        if (q.zip && points.some((x) => !x[3])) {
          // A candidate without a postal code needs independent state support.
          const areas = await byPlace("p:" + q.zip);
          points = points.filter(
            (x) => x[3] === q.zip || areas.some((a) => a[0] === x[0]),
          );
        }
        if (
          !matches.length &&
          p.fallback === "street" &&
          /^\d{1,4}$/.test(q.number ?? "") &&
          q.city.startsWith("hamburg")
        ) {
          points = (
            await read(["i:" + q.city + ":" + street + ":" + q.number])
          ).filter((x) => !q.zip || x[3] === q.zip);
        }
        if (points.length) {
          const answer = result(
            points.sort(
              (a, b) =>
                String(a[8]).localeCompare(String(b[8])) ||
                a[1].localeCompare(b[1]),
            ),
          );
          // A single indexed address does not rule out a namesake in another state.
          if (!q.zip && names.some((x) => x[0] !== points[0][0])) {
            return { ...answer, ambiguous: true, state_ambiguous: true };
          }
          return answer;
        }
      }
      if (q.hasLine && p.fallback !== "area") return result([]);
      const places = await byPlace(q.zip ? "p:" + q.zip : "c:" + q.city);
      const exact = places.filter((x) => !q.city || norm(x[2]) === q.city);
      if (q.hasLine && !q.zip && new Set(exact.map((x) => x[0])).size > 1) {
        // Do not assign an arbitrary state to a failed street search.
        const alternatives = result(exact);
        return {
          ...alternatives,
          alternatives: alternatives.results,
          results: [],
        };
      }
      if (exact.length || !q.zip) return result(exact);
      // A postal code constrains the scope of the St. / Sankt expansion.
      const expand = (s: string) => s.replace(/^sankt/, "st");
      const variants = places.filter(
        (x) => expand(norm(x[2])) === expand(q.city),
      );
      if (
        !variants.length &&
        q.hasLine &&
        p.fallback === "area" &&
        places.length === 1
      ) {
        const coarse = result(places);
        return {
          ...coarse,
          locality_matched: false,
          results: coarse.results.map((r) => ({
            ...r,
            match_level: "postal_code",
          })),
        };
      }
      return result(variants);
    },
    async reverse(y: number, x: number) {
      const d = [-1, 0, 1];
      const keys = d.flatMap((i) =>
        d.map(
          (j) =>
            "g:" + (Math.floor(y * 100) + i) + ":" + (Math.floor(x * 100) + j),
        ),
      );
      const points = (await read(keys))
        .map((r) => ({ r, m: distanceM(y, x, r[4], r[5]) }))
        .filter((x) => x.m <= 600)
        .sort((a, b) => a.m - b.m);
      return result(points.map((x) => x.r));
    },
    async suggest(s: string) {
      const k = norm(s);
      if (k.length < 2) return result([]);
      return result(
        (await read(["a:" + k.slice(0, 8)]))
          .filter((r) => norm(r[2]).startsWith(k))
          .sort((a, b) => a[2].localeCompare(b[2])),
      );
    },
  };
}
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: Env }>("geocoder", undefined, {
  units: { [batch]: (body) => rows(body.addresses, 25) },
});
const common = ["include", "limit"];
app.get("/v1/forward", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, [
    "address",
    "fallback",
    ...common,
  ]);
  return c.json(
    await engine(c.env, c.req.query()).forward(checked(c.req.query("address"))),
  );
});
app.post(batch, async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, []);
  const p = await c.req.json().catch(() => null);
  if (!p || !Array.isArray(p.addresses) || !rows(p.addresses, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  rejectUnknown(p, ["addresses", "fallback", ...common]);
  return c.json({
    results: await mapLimit<string, unknown>(
      p.addresses.map(checked),
      4,
      engine(c.env, p).forward,
    ),
  });
});
app.get("/v1/reverse", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, [
    "latitude",
    "longitude",
    ...common,
  ]);
  const p = c.req.query(),
    y = Number(p.latitude),
    x = Number(p.longitude);
  if (
    !p.latitude?.trim() ||
    !p.longitude?.trim() ||
    !(Math.abs(y) <= 90 && Math.abs(x) <= 180)
  )
    return reject("invalid_request", "Invalid coordinates");
  return c.json(await engine(c.env, p).reverse(y, x));
});
app.get("/v1/autocomplete", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, ["input", ...common]);
  return c.json(
    await engine(c.env, c.req.query()).suggest(checked(c.req.query("input"))),
  );
});
export default app;
