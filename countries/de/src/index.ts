import { variants as mvVariants } from "./mvVariants";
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
import munich from "../munich.json";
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
  string?, // Cadastral district
  string?, // Municipality code
  string?, // Cadastral district code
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
  [
    state,
    id,
    city,
    plz,
    latitude,
    longitude,
    street,
    number,
    quality,
    district,
    ags,
    gmk,
  ]: Row,
  codes: boolean,
) {
  const estimate = quality === "I" || quality === "F";
  const origin = street ? state : "DE";
  if (!Object.hasOwn(sources, origin)) throw Error("Unknown source");
  const regional = sources[origin as keyof typeof sources];
  const meta = origin === "BY" && id.startsWith("LOD2-") ? munich : regional;
  const release =
    meta === munich && id.startsWith("LOD2-E:") ? munich.east : meta;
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
    ...(quality === "D"
      ? { cadastral_district: city }
      : district
        ? { cadastral_district: district }
        : {}),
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
    ...(meta === munich && id.includes(":multi:")
      ? { shared_building: true }
      : {}),
    source_id: origin + ":" + (estimate ? quality + ":" : "") + id,
    ...(estimate
      ? {
          estimated: true,
          support_ids: id.split(",").map((oid) => origin + ":" + oid),
        }
      : {}),
    source: {
      dataset: meta === munich ? "BY-LOD2" : origin,
      version: release.sha256,
      attribution: notice + " " + release.url,
      ...("boundaries" in regional && (origin !== "MV" || !!ags)
        ? {
            boundary_version: regional.boundaries.sha256,
            boundary_attribution: regional.boundaries.attribution,
          }
        : {}),
      ...("crs_note" in meta ? { coordinate_note: meta.crs_note } : {}),
    },
    ...(codes
      ? {
          codes: {
            state,
            postal_code: plz,
            ...(ags && gmk ? { ags, gmk } : {}),
          },
        }
      : {}),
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
// Only the postal file may propose a locality. Never edit a street or number.
function singleEdit(a: string, b: string): boolean {
  if (a.length > b.length) return b.length >= 8 && singleEdit(b, a);
  // Short inputs only qualify when one letter of an adjacent pair
  // was omitted from the postal spelling. Keep this direction asymmetric.
  if (a.length >= 6 && a.length < 8 && b.length === a.length + 1) {
    for (let i = 1; i < b.length; i++) {
      if (
        b[i] === b[i - 1] &&
        /[a-z]/.test(b[i]) &&
        b.slice(0, i) + b.slice(i + 1) === a
      )
        return true;
    }
    return false;
  }
  if (
    a.length < 8 ||
    b.length - a.length > 1 ||
    a.slice(0, 3) !== b.slice(0, 3)
  )
    return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (b.length > a.length) return a.slice(i) === b.slice(i + 1);
  return (
    i < a.length &&
    (a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] &&
        a[i + 1] === b[i] &&
        a.slice(i + 2) === b.slice(i + 2)))
  );
}

export function localityRule(input: string, target: string) {
  const city = norm(input),
    key = norm(target);
  if (city === key || Math.min(city.length, key.length) < 4) return;
  if (norm(target.replace(/ an (der|den) /iu, " a.d. ")) === city)
    return "abbreviation";
  // Bare forms can omit a conventional geographic qualifier.
  const suffix = target.match(
    /^(.+?)(?:\s+\([^()]+\)|\s+(?:am|an der|an den|im|in der|auf dem|auf den|bei|ob der)\s+.+)$/iu,
  );
  if (suffix && norm(suffix[1]) === city) return "qualifier";
  // Do not strip an arbitrary word or replace a conflicting qualifier.
  const parts = input.match(
    /^(.+)(?:\s+(?:OT|GT|Ortsteil)\s+|\s*-\s*)([\p{L}][\p{L} .']*)$/iu,
  );
  if (parts && norm(parts[1]) === key) return "district";
  if (singleEdit(city, key)) return "spelling";
}

// Compare spelling before the house index discards accents and boundaries.
function spelling(s: string) {
  return s.normalize("NFC").toLowerCase().trim().replace(/\s+/g, " ");
}

export function streetAlternative(raw: string) {
  const s = spelling(raw);
  const titles = [
    ["dr.", "doktor"],
    ["prof.", "professor"],
    ["st.", "sankt"],
  ];
  const forms: string[] = [];
  for (const [abbr, full] of titles) {
    for (const [a, b] of [
      [abbr, full],
      [full, abbr],
    ]) {
      if (s.startsWith(a + " ") || s.startsWith(a + "-"))
        forms.push(b + s.slice(a.length));
    }
  }
  if (/\p{L}.*pl\.$/u.test(s)) forms.push(s.slice(0, -3) + "platz");
  if (forms.length !== 1) return;
  return norm(forms[0]).replace(/str$/, "strasse");
}

export function parse(input: string, preserve = false) {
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
    place,
    zip: zip?.[1],
    ...(preserve && end ? { originalStreet: spelling(end[1]) } : {}),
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
const stateCodes = new Set(
  "BW BY BE BB HB HH HE MV NI NW RP SL SN ST SH TH".split(" "),
);
function engine(env: Env, p: Record<string, unknown>) {
  const limit = Number(p.limit ?? 1);
  const state = p.state;
  if (
    state !== undefined &&
    (typeof state !== "string" || !stateCodes.has(state))
  ) {
    return reject("invalid_request", "Pass a two-letter German state code");
  }
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (p.include !== undefined && p.include !== "codes") ||
    (p.fallback !== undefined &&
      p.fallback !== "area" &&
      p.fallback !== "street" &&
      p.fallback !== "locality" &&
      p.fallback !== "spelling")
  )
    return reject("invalid_request", "Invalid options");
  const lookup = reader(env.INDEX);
  // Filter every lookup before ambiguity checks, alternative selection and limits.
  const read =
    state === undefined
      ? lookup
      : async (keys: string[]) =>
          (await lookup(keys)).filter((r) => r[0] === state);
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
  function postalEvidence(area: Row) {
    const e = format(area, false);
    return { locality: area[2], source_id: e.source_id, source: e.source };
  }
  async function recover(
    place: string,
    zip: string,
    street: string,
    number: string,
  ) {
    const areas = await byPlace("p:" + zip);
    const city = norm(place);
    // A postal label can differ from the cadastral form of a preposition.
    const exact = areas.filter((a) => norm(a[2]) === city);
    const options = exact.length
      ? exact
      : areas.filter((a) => localityRule(place, a[2]));
    if (options.length !== 1) return;
    const area = options[0];
    const rule = exact.length ? "abbreviation" : localityRule(place, area[2]);
    if (!rule) return;
    const full = norm(area[2]);
    const short = norm(area[2].replace(/ an (der|den) /iu, " a.d. "));
    const keys = [...new Set([full, short])].filter((k) => k !== city);
    if (!keys.length) return;
    if (rule === "spelling" && (await byPlace("c:" + city)).length) return;
    const candidates = (
      await read(keys.map((k) => "h:" + k + ":" + street + ":" + number))
    ).filter(
      (x) =>
        x[0] === area[0] &&
        x[8] !== "D" &&
        (!x[10] || keys.includes(norm(x[2]))) &&
        (!x[3] || x[3] === zip) &&
        x[7]?.replace(/\s/g, "").toLowerCase() === number,
    );
    if (candidates.length !== 1) return;
    const answer = result(candidates);

    return {
      ...answer,
      results: [
        {
          ...answer.results[0],
          locality_variant: rule,
          locality_matched: false,
          ...(rule === "district" ? { district_verified: false } : {}),
          postal_evidence: postalEvidence(area),
        },
      ],
    };
  }
  return {
    async forward(address: string) {
      const q = parse(address, p.fallback === "spelling");
      if (!q) return result([]);
      if (q.street && q.city) {
        // Prefetch a qualified municipality alongside the complete literal
        // key. Postal names for the complete string only matter on a hit.
        const parts = q.place.match(
          /^(.+?)\s+(?:OT|Ortsteil|Gemarkung)\s+(.+)$/iu,
        );
        const town = parts && norm(parts[1]);
        const [literal, postalNames, alternate, qualified] = await Promise.all([
          read(["h:" + q.city + ":" + q.street + ":" + q.number]),
          q.zip || parts ? Promise.resolve([]) : byPlace("c:" + q.city),
          q.markerStreet
            ? read(["h:" + q.city + ":" + q.markerStreet + ":" + q.number])
            : Promise.resolve([]),
          town
            ? read([
                "h:" +
                  town +
                  ":" +
                  (q.markerStreet ?? q.street) +
                  ":" +
                  q.number,
              ])
            : Promise.resolve([]),
          q.zip && p.fallback === "locality"
            ? byPlace("p:" + q.zip)
            : undefined,
        ]);
        // Some official street names end in "Nr.". A literal candidate
        // (even with a conflicting postcode) blocks reinterpretation.
        const street =
          !literal.length && q.markerStreet ? q.markerStreet : q.street;
        let matches = literal.length ? literal : alternate;
        // Explicit municipality + district is conjunctive. Never drop an
        // unverified district or apply locality/area fallbacks on failure.
        const pair = !matches.length && parts;
        const names =
          parts && matches.length && !q.zip
            ? await byPlace("c:" + q.city)
            : postalNames;
        if (pair) {
          const district = norm(pair[2]);
          if (!town || !district) return result([]);
          matches = qualified.filter(
            (x) =>
              x[0] === "MV" &&
              !!x[10] &&
              norm(x[2]) === town &&
              norm(x[9] ?? "") === district,
          );
          if (!matches.length) return result([]);
        }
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
        if (pair && !points.length) return result([]);
        if (!matches.length && q.zip && q.originalStreet && !q.markerStreet) {
          const shortened = mvVariants.find(
            ([full]) => full === q.originalStreet!.replace(/str\.?$/, "straße"),
          )?.[1];
          const other = shortened
            ? norm(shortened)
            : streetAlternative(q.originalStreet);
          if (other) {
            const choices = (
              await read(["h:" + q.city + ":" + other + ":" + q.number])
            ).filter(
              (x) =>
                (!x[3] || x[3] === q.zip) &&
                x[8] !== "D" &&
                x[7]?.replace(/\s/g, "").toLowerCase() === q.number,
            );
            if (choices.length === 1) {
              const point = choices[0];
              if (
                shortened &&
                (point[0] !== "MV" ||
                  !point[10] ||
                  !point[9] ||
                  norm(point[2]) !== q.city ||
                  spelling(point[6] ?? "").replace(/str\.?$/, "straße") !==
                    shortened)
              )
                return result([]);
              let support;
              if (!point[3] || shortened) {
                const areas = (await byPlace("p:" + q.zip)).filter(
                  (a) =>
                    norm(a[2]) === q.city ||
                    (shortened && norm(a[2]) === norm(point[9] ?? "")),
                );
                if (
                  areas.length !== 1 ||
                  areas[0][0] !== point[0] ||
                  norm(point[2]) !== q.city
                )
                  return result([]);
                support = postalEvidence(areas[0]);
              }
              const hit = result(choices);
              return {
                ...hit,
                results: [
                  {
                    ...hit.results[0],
                    street_variant: shortened ? "surname" : "abbreviation",
                    ...(support ? { postal_evidence: support } : {}),
                  },
                ],
              };
            }
          }
        }
        if (!matches.length && q.zip && p.fallback === "locality") {
          const recovered = await recover(q.place, q.zip, street, q.number!);
          if (recovered) return recovered;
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
          // Rank within one verified municipality only. A locality point
          // is a weak tie-breaker, never a house coordinate or a proof.
          const localTie =
            points.length > 1 &&
            !!points[0][10] &&
            points.every(
              (x) => x[10] === points[0][10] && norm(x[2]) === q.city,
            );
          const centers = localTie
            ? (q.zip ? await byPlace("p:" + q.zip) : names).filter(
                (x) => x[0] === points[0][0] && norm(x[2]) === q.city,
              )
            : [];
          const districtMatch = (x: Row) =>
            Number(localTie && norm(x[9] ?? "") === q.city);
          const separation = (x: Row) =>
            centers.length === 1
              ? distanceM(x[4], x[5], centers[0][4], centers[0][5])
              : 0;
          const exact = (x: Row) =>
            Number(
              !!q.originalStreet && spelling(x[6] ?? "") === q.originalStreet,
            );
          const answer = result(
            points.sort(
              (a, b) =>
                String(a[8]).localeCompare(String(b[8])) ||
                exact(b) - exact(a) ||
                districtMatch(b) - districtMatch(a) ||
                separation(a) - separation(b) ||
                a[1].localeCompare(b[1]),
            ),
          );
          // A single indexed address does not rule out a namesake in another state.
          if (
            points.some((x) => x[0] !== points[0][0]) ||
            (!q.zip && names.some((x) => x[0] !== points[0][0]))
          ) {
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
    "state",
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
  rejectUnknown(p, ["addresses", "state", "fallback", ...common]);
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
