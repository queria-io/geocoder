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
type Site = [string, string, string, string, string | null, string | null, number, number, number];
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
export async function forward(bucket: Bucket, addresses: string[], codes: boolean, limit = 5) {
  const queries = addresses.map(parse);
  const keys = [...new Set(queries.flatMap((q) => (q ? q.keys : [])))];
  const rows = keys.length ? await (await open(bucket)).entries.lookup.many(keys) : [];
  return queries.map((q) => {
    const sites = q ? rows.filter((r) => q.keys.includes(r.k)).map((r) => decode(r.v)) : [];
    const postal = sites.filter((x) =>
      q?.zip
        ? x[2] === q.zip
        : !q?.locality || fold(x[3]) === q.locality || (x[4] && fold(x[4]) === q.locality),
    );
    // Relax a conflicting code only when the supplied postal town confirms the site.
    const eligible = postal.length ? postal : sites.filter((x) => q?.town && fold(x[3]) === q.town);
    const hits = q
      ? eligible
          .map((x) => ({
            x,
            score:
              Number(literal(x[0]) === literal(q.street)) * 4 +
              Number(q.context.includes(fold(x[3]))) * 2 +
              Number(!!x[4] && q.context.includes(fold(x[4]))),
          }))
          .sort((a, b) => b.score - a.score || a.x[8] - b.x[8])
      : [];
    return {
      postal_code_relaxed: !!hits.length && !postal.length,
      candidate_count: hits.length,
      ambiguous: hits.length > 1 && hits[0].score === hits[1].score,
      results: hits.slice(0, limit).map((h) => result(h.x, codes)),
    };
  });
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
app.get("/v1/forward", async (c) => {
  const p = new URL(c.req.url).searchParams;
  rejectUnknown(p, ["address", "include", "limit"]);
  const { codes, limit } = options(c.req.query());
  return c.json({
    ...(await forward(c.env.INDEX, [validate(p.get("address"))], codes, limit))[0],
    source,
  });
});
app.on(["GET", "POST"], batch, async (c) => {
  const p = new URL(c.req.url).searchParams;
  const post = c.req.method === "POST";
  rejectUnknown(p, post ? [] : ["address", "include", "limit"]);
  if (post && !c.req.header("content-type")?.startsWith("application/json"))
    return reject("invalid_request", "Send JSON");
  const data = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!data || typeof data !== "object" || Array.isArray(data))
    return reject("invalid_request", "Expected an object");
  if (post) rejectUnknown(data, ["addresses", "include", "limit"]);
  const list = post ? data.addresses : p.getAll("address");
  if (!Array.isArray(list) || !rows(list, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  const { codes, limit } = options(data);
  return c.json({ results: await forward(c.env.INDEX, list.map(validate), codes, limit), source });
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
