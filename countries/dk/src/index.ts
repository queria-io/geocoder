import { apiApp, reject, rows, type ApiBindings } from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { distanceM } from "../../../worker/src/nearby";
import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";

export type Bucket = {
  get(
    key: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
const memories = new WeakMap<Bucket, Map<string, unknown>>();
async function open(bucket: Bucket) {
  const memory = memories.get(bucket) ?? new Map();
  memories.set(bucket, memory);
  const read = async (path: string, range?: { offset: number; length: number }) => {
    const file = await bucket.get(path, range ? { range } : undefined);
    if (!file) throw Error("Missing index data");
    return file.arrayBuffer();
  };
  return createClient(search, {
    memory,
    files: (path) => read(path),
    range: (p, offset, length) => read(p, { offset, length }),
  });
}

const literal = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\d]/gu, "");
const fold = (s: string) =>
  literal(s)
    .replaceAll("æ", "ae")
    .replaceAll("ø", "oe")
    .replaceAll("å", "aa")
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
export function parse(address: string) {
  const s = address.trim().replace(/[,\s]+(?:danmark|denmark)$/i, "");
  const zip = [...s.matchAll(/(?:^|[\s,])(?:dk[- ]?)?(\d{4})(?=\s|,|$)/gi)].at(-1);
  const head = s
    .slice(0, zip?.index)
    .split(/[,\n]/)[0]
    .trim()
    .replace(
      /\s+(?:st(?:ueplan)?|kl[d1-9]?|\d{1,2}\.)\.?\s*(?:sal\.?\s*)?(?:th|tv|mf|\d{1,4})\.?$/i,
      "",
    );
  const m =
    /^(.+?)\s+(\d{1,3})\s*([a-zæøå]?)$/i.exec(head) ??
    /^(.+?[^\d\s])(\d{1,3})([a-zæøå]?)$/i.exec(head);
  if (!m) return null;
  const keys = ["h/" + fold(m[1]) + "/" + (m[2] + m[3]).toLowerCase()];
  // The last digits can belong to a numbered street when all spaces are lost.
  if (!/\s/.test(head) && zip)
    for (let i = 1; i < m[2].length; i++) {
      keys.push("h/" + fold(m[1]) + m[2].slice(0, i) + "/" + (m[2].slice(i) + m[3]).toLowerCase());
    }
  const locality = !zip && s.includes(",") ? s.split(",").at(-1)?.trim() : "";
  return {
    locality:
      locality && /^[\p{L} .'-]+$/u.test(locality) && !/^(?:st|kl|th|tv|mf)\b/i.test(locality)
        ? fold(locality)
        : "",
    keys,
    street: m[1],
    zip: zip?.[1],
    town: zip ? fold(s.slice(zip.index + zip[0].length)) : "",
    context: fold(s.slice(head.length)),
  };
}
export type Site = [
  string,
  string,
  string,
  string,
  string | null,
  string | null,
  number,
  number,
  number,
  number,
];
function decode(v: string): Site {
  return JSON.parse(v);
}
function result(
  [street, house_number, postal_code, town, district, code, latitude, longitude, source_row]: Site,
  codes: boolean,
) {
  return {
    street,
    house_number,
    formatted_address: [street + " " + house_number, district, postal_code + " " + town]
      .filter(Boolean)
      .join(", "),
    latitude,
    longitude,
    match_level: "house_number",
    coordinates_level: "address_point",
    source: {
      dataset: "Klimadatastyrelsen DAR",
      version: "2026-03-27",
      source_row,
      license: "CC BY 4.0",
      url: "https://datafordeler.dk/dataoversigt/danmarks-adresseregister-dar/dar-graphql/",
    },
    ...(codes ? { codes: { postal_code, local_government_code: code } } : {}),
  };
}
type Context = {
  scope?: "single_municipality";
  local_government_code?: string;
  ambiguity?: "reject" | "rank";
};
type Query = NonNullable<ReturnType<typeof parse>>;
const roadKey = (q: Query) => "r/" + fold(q.street) + "/" + q.zip;

function localCandidates(q: Query, nearby: Site[]) {
  const postal = nearby.filter((x) =>
    q.zip
      ? x[2] === q.zip
      : !q.locality || fold(x[3]) === q.locality || (x[4] && fold(x[4]) === q.locality),
  );
  const eligible = postal.length ? postal : nearby.filter((x) => q.town && fold(x[3]) === q.town);
  return { postal, eligible };
}

// Every row must support the same unique municipality before filtering.
export function sharedCode(sets: Site[][]) {
  if (sets.length < 2) return;
  let common: Set<string> | undefined;
  for (const sites of sets) {
    const codes = new Set<string>();
    for (const x of sites) {
      if (!x[5]) return;
      if (!common || common.has(x[5])) codes.add(x[5]);
    }
    if (!codes.size) return;
    common = codes;
  }
  return common?.size === 1 ? [...common][0] : undefined;
}

// Propose a code only for checking exceptions. Never return it on votes alone.
export function proposal(groups: Site[][]) {
  const counts = new Map<string, number>();
  for (const group of groups) {
    for (const code of new Set(group.map((x) => x[5])))
      if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  const votes = [...counts].sort((a, b) => b[1] - a[1]);
  if (!votes.length || votes[0][1] * 2 <= groups.length || votes[0][1] === votes[1]?.[1]) return;
  return votes[0][0];
}

type Membership = [string, string | null];

export function postalReference(areas: Membership[], target?: string) {
  const all = new Set(areas.map(([zip]) => zip));
  const selected = target
    ? new Set(areas.filter(([, code]) => code === target).map(([zip]) => zip))
    : all;
  // A globally unique postcode remains valid even if the batch hypothesis fails.
  if (all.size === 1) return { zip: [...all][0], conditional: false };
  if (selected.size === 1) return { zip: [...selected][0], conditional: true };
  return undefined;
}

export function rank(
  q: Query,
  sites: Site[],
  codes: boolean,
  limit: number,
  options: Context,
  streetOnly = false,
) {
  // Permit at most the next odd or even number on the same side.
  const number = parseInt(q.keys[0].split("/")[2], 10);
  const nearby = streetOnly
    ? sites.filter((x) => Math.abs(parseInt(x[1], 10) - number) <= 2)
    : sites;
  const { postal, eligible } = localCandidates(q, nearby);
  const hits = eligible
    .map((x) => ({
      x,
      score:
        Number(literal(x[0]) === literal(q.street)) * 4 +
        Number(q.context.includes(fold(x[3]))) * 2 +
        Number(!!x[4] && q.context.includes(fold(x[4]))),
      gap: streetOnly ? Math.abs(parseInt(x[1], 10) - number) : 0,
    }))
    .sort((a, b) => b.score - a.score || a.gap - b.gap || b.x[9] - a.x[9] || a.x[8] - b.x[8]);
  const ambiguous =
    hits.length > 1 && hits[0].score === hits[1].score && hits[0].gap === hits[1].gap;
  const withheld = ambiguous && options.ambiguity === "reject";
  return {
    postal_code_relaxed: !!hits.length && !postal.length,
    candidate_count: hits.length,
    ambiguous,
    withheld,
    results: withheld
      ? []
      : hits.slice(0, limit).map(({ x }) => {
          const r = result(x, codes);
          if (!streetOnly) return r;
          // A nearby registered number anchors the street estimate. Never assert a house match.
          return {
            ...r,
            house_number: "",
            formatted_address: [r.street, x[4], x[2] + " " + x[3]].filter(Boolean).join(", "),
            match_level: "street",
            coordinates_level: "street_reference",
            reference_house_number: x[1],
          };
        }),
  };
}
export async function forward(
  bucket: Bucket,
  addresses: string[],
  codes: boolean,
  limit = 5,
  options: Context = {},
) {
  const queries = addresses.map(parse);
  async function lookup(keys: string[]) {
    const groups = new Map<string, Site[]>();
    if (keys.length) {
      const rows = await (await open(bucket)).entries.lookup.many([...new Set(keys)]);
      for (const r of rows) {
        const x = decode(r.v);
        if (options.local_government_code && x[5] !== options.local_government_code) continue;
        if (!groups.has(r.k)) groups.set(r.k, []);
        groups.get(r.k)!.push(x);
      }
    }
    return groups;
  }
  const exact = await lookup(queries.flatMap((q) => q?.keys ?? []));
  const matches = queries.map((q) => (q ? q.keys.flatMap((k) => exact.get(k) ?? []) : []));
  const eligible = options.scope
    ? queries.map((q, i) => (q ? localCandidates(q, matches[i]).eligible : []))
    : [];
  let shared = options.scope ? sharedCode(eligible) : undefined;
  const bare = queries.map((q) => q && !q.zip && !q.locality);
  const possible = options.scope && !shared && bare.every(Boolean) ? proposal(eligible) : undefined;
  const requested = queries.map((q, i) =>
    q && bare[i] && (!matches[i].length || (possible && !matches[i].some((x) => x[5] === possible)))
      ? "p/" + fold(q.street)
      : "",
  );
  // Prefix suggestions truncate common streets. Read complete postal memberships instead.
  const memberships = new Map<string, Membership[]>();
  const requestedKeys = [...new Set(requested.filter(Boolean))];
  if (requestedKeys.length) {
    for (const { k, v } of await (await open(bucket)).entries.lookup.many(requestedKeys)) {
      if (!memberships.has(k)) memberships.set(k, []);
      memberships.get(k)!.push(JSON.parse(v));
    }
  }
  const refs = requested.map((key) => {
    const location = postalReference(
      memberships.get(key) ?? [],
      options.local_government_code ?? possible,
    );
    return location
      ? { key: "r/" + key.slice(2) + "/" + location.zip, conditional: location.conditional }
      : undefined;
  });
  const references = await lookup(refs.flatMap((r) => (r ? [r.key] : [])));
  const alternatives = refs.map((r) => (r ? (references.get(r.key) ?? []) : []));
  const streetResult = (q: Query, sites: Site[], code?: string) =>
    rank(q, code ? sites.filter((x) => x[5] === code) : sites, codes, limit, options, true);
  if (
    possible &&
    queries.every(
      (q, i) =>
        q &&
        (matches[i].some((x) => x[5] === possible) ||
          streetResult(q, alternatives[i], possible).candidate_count > 0),
    )
  )
    shared = possible;
  const answers = queries.map((q, i) =>
    q
      ? rank(
          q,
          shared ? matches[i].filter((x) => x[5] === shared) : matches[i],
          codes,
          limit,
          options,
        )
      : {
          postal_code_relaxed: false,
          candidate_count: 0,
          ambiguous: false,
          withheld: false,
          results: [],
        },
  );
  const roads = await lookup(
    queries.flatMap((q, i) => (q?.zip && !answers[i].candidate_count ? [roadKey(q)] : [])),
  );
  const output = queries.map((q, i) => {
    if (!q || answers[i].candidate_count) return answers[i];
    if (q.zip) return streetResult(q, roads.get(roadKey(q)) ?? []);
    if (!alternatives[i].length) return answers[i];
    // A failed list proposal must not leak a geographic preference into individual answers.
    if (possible && !shared && refs[i]?.conditional) return answers[i];
    return streetResult(q, alternatives[i], shared);
  });
  return options.scope
    ? output.map((answer) => ({ ...answer, municipality_inferred: !!shared }))
    : output;
}
const source = {
  dataset: "Klimadatastyrelsen DAR",
  version: "2026-03-27",
  attribution:
    "Klimadatastyrelsen, DAR via OpenAddresses (projected and grouped), CC BY 4.0. Indeholder data fra Styrelsen for Dataforsyning og Effektivisering, DAGI Kommuneinddeling, 18. marts 2022.",
  url: "https://datafordeler.dk/dataoversigt/danmarks-adresseregister-dar/dar-graphql/",
  license: "https://creativecommons.org/licenses/by/4.0/",
  boundary_terms:
    "https://github.com/justinelliotmeyers/DANMARK_DAGI_2022/blob/6c9355f/Vilk%C3%A5r%20for%20brug%20af%20frie%20geografiske%20data.pdf",
};
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: ApiBindings & { INDEX: Bucket } }>("geocoder", undefined, {
  units: { [batch]: (body, p) => rows(body.addresses ?? p.getAll("address"), 25) },
});
function options(params: Record<string, unknown>) {
  const limit = Number(params.limit ?? 5);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 5 ||
    (params.include !== undefined && params.include !== "codes")
  )
    return reject("invalid_request", "Use limit 1 to 5 and include=codes");
  return { codes: params.include === "codes", limit };
}
function validate(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 250)
    return reject("invalid_request", "Pass an address of 1 to 250 characters");
  return value.trim();
}
function context(p: Record<string, unknown>): Context {
  const { local_government_code, ambiguity } = p;
  if (
    local_government_code !== undefined &&
    (typeof local_government_code !== "string" || !/^\d{4}$/.test(local_government_code))
  )
    return reject("invalid_request", "Use a four-digit municipality code");
  if (ambiguity !== undefined && ambiguity !== "reject" && ambiguity !== "rank")
    return reject("invalid_request", "Use ambiguity=rank or reject");
  return { local_government_code, ambiguity };
}
app.get("/v1/forward", async (c) => {
  const p = new URL(c.req.url).searchParams;
  rejectUnknown(p, ["address", "include", "limit", "local_government_code", "ambiguity"]);
  const { codes, limit } = options(c.req.query());
  return c.json({
    ...(
      await forward(c.env.INDEX, [validate(p.get("address"))], codes, limit, context(c.req.query()))
    )[0],
    source,
  });
});
app.on(["GET", "POST"], batch, async (c) => {
  const p = new URL(c.req.url).searchParams;
  const post = c.req.method === "POST";
  rejectUnknown(
    p,
    post ? [] : ["address", "include", "limit", "local_government_code", "ambiguity", "scope"],
  );
  if (post && !c.req.header("content-type")?.startsWith("application/json"))
    return reject("invalid_request", "Send JSON");
  const data = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!data || typeof data !== "object" || Array.isArray(data))
    return reject("invalid_request", "Expected an object");
  if (post)
    rejectUnknown(data, [
      "addresses",
      "include",
      "limit",
      "local_government_code",
      "ambiguity",
      "scope",
    ]);
  const list = post ? data.addresses : p.getAll("address");
  if (!Array.isArray(list) || !rows(list, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  const { codes, limit } = options(data);
  if (
    data.scope !== undefined &&
    (data.scope !== "single_municipality" ||
      data.local_government_code !== undefined ||
      list.length < 2)
  )
    return reject(
      "invalid_request",
      "Use scope=single_municipality for two or more addresses without a municipality code",
    );
  return c.json({
    results: await forward(c.env.INDEX, list.map(validate), codes, limit, {
      ...context(data),
      scope: data.scope,
    }),
    source,
  });
});
app.get("/v1/reverse", async (c) => {
  const p = new URL(c.req.url).searchParams;
  rejectUnknown(p, ["latitude", "longitude", "include", "limit"]);
  const { codes, limit } = options(c.req.query());
  const lat = Number(p.get("latitude")),
    lon = Number(p.get("longitude"));
  if (!(lat >= 54 && lat <= 58 && lon >= 7 && lon <= 16))
    return reject("invalid_request", "Coordinates outside Denmark");
  const keys = [];
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      keys.push("g/" + (Math.floor(lat * 500) + i) + "/" + (Math.floor(lon * 250) + j));
  const hits = (await (await open(c.env.INDEX)).entries.lookup.many(keys))
    .map((r) => {
      const x = decode(r.v);
      return { ...result(x, codes), distance: distanceM(lat, lon, x[6], x[7]) };
    })
    .filter((x) => x.distance <= 200)
    .sort((a, b) => a.distance - b.distance || a.source.source_row - b.source.source_row);
  return c.json({
    source,
    results: hits.slice(0, limit),
    candidate_count: hits.length,
    ambiguous: hits.length > 1 && hits[0].distance === hits[1].distance,
  });
});
app.get("/v1/autocomplete", async (c) => {
  const p = new URL(c.req.url).searchParams;
  rejectUnknown(p, ["address", "include", "limit"]);
  const { codes, limit } = options(c.req.query());
  const address = validate(p.get("address"));
  if (fold(address).length < 2) return reject("invalid_request", "Use at least two letters");
  const rows = await (await open(c.env.INDEX)).entries.lookup.many(["s/" + fold(address)]);
  const suggestions = rows
    .map((r) => {
      const [street, postal_code, town] = JSON.parse(r.v);
      return {
        formatted_address: street + ", " + postal_code + " " + town,
        street,
        match_level: "street",
        coordinates_level: null,
        source: "Klimadatastyrelsen DAR 2026-03-27 (CC BY 4.0)",
        ...(codes ? { codes: { postal_code } } : {}),
      };
    })
    .sort(
      (a, b) =>
        a.street.length - b.street.length ||
        a.formatted_address.localeCompare(b.formatted_address, "da"),
    );
  return c.json({
    source,
    results: suggestions.slice(0, limit),
    ambiguous: suggestions.length > 1,
  });
});
export default app;
