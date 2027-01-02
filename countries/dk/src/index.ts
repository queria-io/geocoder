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
export async function open(bucket: Bucket) {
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

const spelling = (s: string) => s.normalize("NFC").toLowerCase();
const literal = (s: string) => spelling(s).replace(/[^\p{L}\d]/gu, "");
// The caller may have dropped separators. Only count the ones they retained.
// Equal letters ensure a subsequence match cannot skip a letter or digit.
function preserves(typed: string, registered: string) {
  let at = 0;
  for (let i = 0; i < registered.length; i++) {
    if (typed[at] === registered[i]) at++;
  }
  return at === typed.length;
}
const fold = (s: string) =>
  literal(s)
    .replaceAll("æ", "ae")
    .replaceAll("ø", "oe")
    .replaceAll("å", "aa")
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
export function parse(address: string) {
  const s = address.trim().replace(/[,\s]+(?:danmark|denmark)$/i, "");
  // A final four-digit door after a comma and dotted floor is not a postal district.
  const door = /,\s*(?:st|kl|\d{1,2})\.\s+\d{4}$/i.test(s);
  let zip = [...s.matchAll(/(?:^|[\s,])(?:dk[- ]?)?(\d{4})(?=\s|,|$)/gi)].at(-1);
  if (door) zip = undefined;
  // A street may end in a year. Keep explicit DK codes and already numbered addresses intact.
  if (
    zip &&
    /^\s\d{4}$/.test(zip[0]) &&
    /\p{L}$/u.test(s.slice(0, zip.index)) &&
    !/\d\s*\p{L}?$/u.test(s.slice(0, zip.index)) &&
    /^\s+\d{1,3}\s*[a-zæøå]?$/i.test(s.slice(zip.index + zip[0].length))
  )
    zip = undefined;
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
  const tail = s
    .slice(head.length, zip?.index)
    .split(",")
    .filter((x) => x.trim())[0]
    ?.trim();
  const room =
    tail && /^(st(?:ueplan)?|kl|\d{1,2})\.?\s*(?:sal\.?\s*)?(th|tv|mf|\d{1,4})?\.?$/i.exec(tail);
  const unit = room
    ? [room[1].toLowerCase().replace("stueplan", "st"), room[2]?.toLowerCase()]
        .filter(Boolean)
        .join(" ")
    : undefined;
  const locality = !zip && s.includes(",") ? s.split(",").at(-1)?.trim() : "";
  return {
    locality:
      locality && /^[\p{L} .'-]+$/u.test(locality) && !/^(?:st|kl|th|tv|mf)\b/i.test(locality)
        ? fold(locality)
        : "",
    keys,
    unit,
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
  string[]?,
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
  housing?: "single_family" | "multi_family";
  scope?: "single_municipality" | "single_postal_code";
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

// Every row must support the same unique district before filtering.
export function sharedCode(sets: Site[][], field: 2 | 5 = 5) {
  if (sets.length < 2) return;
  let common: Set<string> | undefined;
  for (const sites of sets) {
    const codes = new Set<string>();
    for (const x of sites) {
      if (!x[field]) return;
      if (!common || common.has(x[field])) codes.add(x[field]);
    }
    if (!codes.size) return;
    common = codes;
  }
  return common?.size === 1 ? [...common][0] : undefined;
}

// An absent exact key carries no location evidence. Require two distinct
// streets that each identify the common postcode without help from the list.
export function partialPostcode(groups: Site[][]) {
  const present = groups.filter((group) => group.length);
  if (present.length === groups.length) return;
  const code = sharedCode(present, 2);
  if (!code) return;
  const streets = new Set<string>();
  for (const group of present) {
    if (group.every((site) => site[2] === code)) streets.add(fold(group[0][0]));
    if (streets.size >= 2) return code;
  }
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

// Unsuffixed houses already have exact keys. Only lettered entrances need a second key.
export function referenceKeys(q: Query) {
  const stem = parseInt(q.keys[0].split("/")[2], 10);
  const road = fold(q.street) + "/";
  const keys: string[] = [];
  for (let n = Math.max(1, stem - 2); n <= Math.min(999, stem + 2); n++) {
    keys.push("n/" + road + n);
    if (!q.keys.includes("h/" + road + n)) keys.push("h/" + road + n);
  }
  return keys;
}

// Only expand a standalone leading token. Never infer a postcode from an abbreviation.
const expansions = new Map<string, string[]>([
  ["skt", ["sankt"]],
  ["sct", ["sankt"]],
  ["nr", ["nørre"]],
  ["gl", ["gammel"]],
  ["ll", ["lille"]],
  ["sdr", ["sønder", "søndre"]],
]);
export function aliasKeys(q: Query) {
  if ((!q.zip && q.locality) || q.keys.length !== 1) return [];
  const parts = /^([a-z]+)\.?\s+(.+)$/i.exec(q.street);
  if (!parts) return [];
  const suffix = "/" + q.keys[0].split("/")[2];
  return (expansions.get(parts[1].toLowerCase()) ?? []).map(
    (prefix) => "h/" + fold(prefix + parts[2]) + suffix,
  );
}

// Danish address-writing guidance, pp. 9–10. These are search hints,
// never official short-name declarations.
const contractions: Record<string, string> = {
  alle: "a",
  boulevard: "boul",
  gade: "g",
  kirke: "kr",
  kvarter: "kvt",
  passage: "pas",
  plads: "pl",
  station: "st",
  straede: "str",
  torv: "t",
  vej: "v",
  vaenge: "vg",
  borgmester: "borgm",
  prinsesse: "prs",
  dronning: "dronn",
  kronprinsesse: "kprs",
  christian: "chr",
  edvard: "edv",
  frederik: "fr",
  johannes: "johs",
  vilhelm: "vilh",
};
const words = (s: string) =>
  s
    .split(/[.\s]+/)
    .map(fold)
    .filter(Boolean);
export function longForm(short: string, full: string) {
  const a = words(short),
    b = words(full);
  if (!a.length || short.length > 20 || full.length <= 20 || a.length !== b.length) return false;
  return a.every(
    (w, i) => w === b[i] || contractions[b[i]] === w || (short.length === 20 && b[i].startsWith(w)),
  );
}

const shortWords = new Set(Object.values(contractions));
function longKey(q: Query) {
  const first = fold(q.street)[0];
  if (!first || q.street.length > 20 || q.keys.length !== 1 || (!q.zip && q.locality)) return;
  if (q.street.length < 20 && !words(q.street).some((w) => shortWords.has(w))) return;
  return "l/" + first + "/" + q.keys[0].split("/")[2];
}

export function resolveAlias(q: Query, candidates: Site[]) {
  const local = q.zip ? candidates.filter((x) => x[2] === q.zip) : candidates;
  return local.length === 1 ? local[0] : undefined;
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
  // Unit labels are a ranking hint, never proof of a building's use.
  const housing = !streetOnly && !q.zip && !q.locality && !q.unit ? options.housing : undefined;
  // A folded key may bring together distinct official word boundaries.
  // Keep the ambiguity flag independent of this weak tie breaker.
  const typed =
    !streetOnly && !q.zip && !q.context && eligible.length > 1 ? spelling(q.street) : undefined;
  const letters = literal(q.street);
  const marked =
    typed && typed !== letters && eligible.some((x) => spelling(x[0]) === typed)
      ? typed
      : undefined;
  const hits = eligible
    .map((x) => {
      const same = literal(x[0]) === letters;
      return {
        x,
        score:
          Number(same) * 4 +
          Number(q.context.includes(fold(x[3]))) * 2 +
          Number(!!x[4] && q.context.includes(fold(x[4]))),
        spelled: same && marked !== undefined && preserves(marked, spelling(x[0])),
        preferred: !!housing && !!x[10]?.length === (housing === "multi_family"),
        unit: !streetOnly && !!q.unit && !!x[10]?.includes(q.unit),
        gap: streetOnly ? Math.abs(parseInt(x[1], 10) - number) : 0,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.gap - b.gap ||
        Number(b.unit) - Number(a.unit) ||
        Number(b.preferred) - Number(a.preferred) ||
        Number(b.spelled) - Number(a.spelled) ||
        b.x[9] - a.x[9] ||
        a.x[8] - b.x[8],
    );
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
      : hits.slice(0, limit).map(({ x, unit, preferred }) => {
          const r = result(x, codes);
          if (housing) return { ...r, housing_preferred: preferred };
          if (!streetOnly) return q.unit ? { ...r, unit_matched: unit } : r;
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
  const postalScope = options.scope === "single_postal_code";
  const field = postalScope ? 2 : 5;
  let shared = options.scope ? sharedCode(eligible, field) : undefined;
  const bare = queries.map((q) => q && !q.zip && !q.locality);
  const partial =
    postalScope && !shared && bare.every(Boolean) ? partialPostcode(eligible) : undefined;
  const possible =
    options.scope === "single_municipality" && !shared && bare.every(Boolean)
      ? proposal(eligible)
      : undefined;
  const requested = queries.map((q, i) => {
    if (!q) return [];
    if (q.zip && !localCandidates(q, matches[i]).eligible.length) return [roadKey(q)];
    if (bare[i] && (!matches[i].length || (possible && !matches[i].some((x) => x[5] === possible))))
      return referenceKeys(q);
    return [];
  });
  const expanded = queries.map((q, i) =>
    q && requested[i].length && (q.zip || !matches[i].length) ? aliasKeys(q) : [],
  );
  const long = queries.map((q, i) =>
    q && requested[i].length && (q.zip || !matches[i].length) ? longKey(q) : undefined,
  );
  const references = await lookup([
    ...requested.flat(),
    ...expanded.flat(),
    ...long.filter((k): k is string => !!k),
  ]);
  const alternatives = requested.map((keys) => keys.flatMap((k) => references.get(k) ?? []));
  const streetResult = (q: Query, sites: Site[], code?: string) =>
    rank(q, code ? sites.filter((x) => x[field] === code) : sites, codes, limit, options, true);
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
  const scopeCode = matches.map((group) => shared ?? (group.length ? partial : undefined));
  const answers = queries.map((q, i) =>
    q
      ? rank(
          q,
          scopeCode[i] ? matches[i].filter((x) => x[field] === scopeCode[i]) : matches[i],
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
  const output = queries.map((q, i) => {
    if (!q || answers[i].candidate_count) return answers[i];
    if (alternatives[i].length) return streetResult(q, alternatives[i], shared);
    if (shared) return answers[i];
    let candidates = expanded[i].flatMap((k) => references.get(k) ?? []);
    if (q.zip) candidates = candidates.filter((x) => x[2] === q.zip);
    const key = long[i];
    if (!candidates.length && key)
      candidates = (references.get(key) ?? []).filter((x) => longForm(q.street, x[0]));
    const alias = resolveAlias(q, candidates);
    if (!alias) return answers[i];
    const hit = rank(q, [alias], codes, limit, options);
    return { ...hit, results: hit.results.map((r) => ({ ...r, street_expanded: true })) };
  });
  if (postalScope)
    return output.map((answer, i) => ({ ...answer, postal_code_inferred: !!scopeCode[i] }));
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
  const { local_government_code, ambiguity, housing } = p;
  if (housing !== undefined && housing !== "single_family" && housing !== "multi_family")
    return reject("invalid_request", "Use housing=single_family or multi_family");
  if (
    local_government_code !== undefined &&
    (typeof local_government_code !== "string" || !/^\d{4}$/.test(local_government_code))
  )
    return reject("invalid_request", "Use a four-digit municipality code");
  if (ambiguity !== undefined && ambiguity !== "reject" && ambiguity !== "rank")
    return reject("invalid_request", "Use ambiguity=rank or reject");
  return { local_government_code, ambiguity, housing };
}
app.get("/v1/forward", async (c) => {
  const p = new URL(c.req.url).searchParams;
  rejectUnknown(p, [
    "address",
    "include",
    "limit",
    "local_government_code",
    "housing",
    "ambiguity",
  ]);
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
    post
      ? []
      : ["address", "include", "limit", "local_government_code", "housing", "ambiguity", "scope"],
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
      "housing",
      "ambiguity",
      "scope",
    ]);
  const list = post ? data.addresses : p.getAll("address");
  if (!Array.isArray(list) || !rows(list, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  const { codes, limit } = options(data);
  if (
    data.scope !== undefined &&
    ((data.scope !== "single_municipality" && data.scope !== "single_postal_code") ||
      data.local_government_code !== undefined ||
      list.length < 2)
  )
    return reject(
      "invalid_request",
      "Use scope=single_municipality or single_postal_code for two or more addresses without a municipality code",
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
