import {
  apiApp,
  reject,
  rows,
  type ApiBindings,
} from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { store, type Bucket } from "./store";
import { endpoints, postalDetail } from "./postal";
import { premises } from "./premises";
import { recover } from "./extended";
import { directory } from "./directory";
import { forward, canRetryUnit } from "./forward";
type Env = ApiBindings & {
  INDEX: Bucket;
  DIRECTORIES?: Bucket;
};
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: Env }>("geocoder", undefined, {
  units: {
    [batch]: (body, query) =>
      rows(body.addresses ?? query.getAll("address"), 25),
  },
});
const source = (version: string) => ({
  dataset: "Syke Ryhti",
  municipal_names: "Statistics Finland, municipal divisions 2026",
  version,
  license: "https://creativecommons.org/licenses/by/4.0/",
  changes: "Selected fields, normalized keys and rounded coordinates",
});
function options(p: Record<string, unknown>) {
  const limit = Number(p.limit ?? 1);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (p.include !== undefined && p.include !== "codes")
  )
    reject("invalid_request", "Use limit 1 to 20 and include=codes");
  return { codes: p.include === "codes", limit };
}
function fallbackMode(
  p: Record<string, unknown>,
  env: Env,
): boolean | "locality" | "unit" | "directory" | "directory_unit" | "extended" {
  if (
    (p.fallback === "directory" ||
      p.fallback === "directory_unit" ||
      p.fallback === "extended") &&
    env.DIRECTORIES
  )
    return p.fallback;
  if (p.fallback === "unit") return "unit";
  if (p.fallback === "locality") return "locality";
  if (p.fallback !== undefined && p.fallback !== "street")
    reject("invalid_request", "Unsupported or unavailable fallback");
  return p.fallback === "street";
}
function lookup(
  env: Env,
  read: ReturnType<typeof store>,
  mode: ReturnType<typeof fallbackMode>,
  codes: boolean,
  limit: number,
) {
  let cityRead: ReturnType<typeof store> | undefined;
  async function openDirectory() {
    cityRead ??= store(env.DIRECTORIES!);
    if ((await cityRead.directoryVersion()) !== "2026-12-30")
      throw Error("Unexpected directory version");
    return cityRead;
  }
  return async (address: string) => {
    const useCities =
      mode === "directory" || mode === "directory_unit" || mode === "extended";
    // A retry may need the same numbered rows under a different locality.
    let numbered: { key: string; rows: string[][] } | undefined;
    const national =
      mode !== "extended"
        ? read
        : async (keys: string[]) => {
            if (keys.length !== 1 || !keys[0].startsWith("a:"))
              return read(keys);
            if (numbered?.key !== keys[0])
              numbered = { key: keys[0], rows: await read(keys) };
            return numbered.rows;
          };
    const primary = await forward(
      national,
      address,
      codes,
      limit,
      useCities ? false : mode,
    );
    if (!useCities || primary.results.length) return primary;
    const municipal = await directory(
      async (keys) => (await openDirectory())(keys),
      address,
      codes,
      limit,
    );
    if (municipal) return municipal;
    const unit =
      mode !== "directory" && canRetryUnit(address)
        ? await forward(read, address, codes, limit, "unit")
        : primary;
    if (unit.results.length || mode !== "extended") return unit;
    const recovered = await recover(national, address, codes, limit);
    if (recovered) {
      if (recovered.results[0]?.match_level !== "street") return recovered;
      return (await endpoints(national, address, codes, limit)) ?? recovered;
    }
    const supplement = await openDirectory();
    if (!(await supplement.hasNamedSites())) return primary;
    if ((await read.version()) !== "2026-12-30")
      throw Error("Mismatched Ryhti delivery");
    return (
      (await premises(national, supplement, address, codes, limit)) ??
      (await postalDetail(national, supplement, address, codes, limit)) ??
      primary
    );
  };
}
function validate(s: unknown) {
  if (typeof s !== "string" || !s.trim() || s.length > 250)
    return reject("invalid_request", "Expected 1 to 250 characters");
  return s;
}
app.get("/v1/forward", async (c) => {
  const query = new URL(c.req.url).searchParams;
  rejectUnknown(query, ["address", "limit", "include", "fallback"]);
  const { codes, limit } = options(c.req.query());
  const address = validate(query.get("address"));
  const mode = fallbackMode(c.req.query(), c.env);
  const read = store(c.env.INDEX);
  const response = await lookup(c.env, read, mode, codes, limit)(address);
  const first = response.results[0];
  return c.json({
    ...response,
    source:
      first && "source" in first ? first.source : source(await read.version()),
  });
});
import { mapLimit } from "../../../worker/src/limit";
import { distanceM } from "../../../worker/src/nearby";
import { norm, result } from "./forward";
app.on(["GET", "POST"], batch, async (c) => {
  const post = c.req.method === "POST";
  const query = new URL(c.req.url).searchParams;
  rejectUnknown(query, post ? [] : ["address", "limit", "include", "fallback"]);
  const data = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!data || typeof data !== "object" || Array.isArray(data))
    return reject("invalid_request", "Expected a JSON object");
  if (post) rejectUnknown(data, ["addresses", "limit", "include", "fallback"]);
  const list = post ? data.addresses : query.getAll("address");
  if (!Array.isArray(list) || !rows(list, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  const { limit, codes } = options(data);
  const estimate = fallbackMode(data, c.env);
  const read = store(c.env.INDEX);
  const results = await mapLimit(
    list.map(validate),
    4,
    lookup(c.env, read, estimate, codes, limit),
  );
  return c.json({ results, source: source(await read.version()) });
});
app.get("/v1/reverse", async (c) => {
  const q = new URL(c.req.url).searchParams;
  rejectUnknown(q, ["latitude", "longitude", "include", "limit"]);
  const lat = Number(q.get("latitude")),
    lng = Number(q.get("longitude"));
  if (
    !q.get("latitude")?.trim() ||
    !q.get("longitude")?.trim() ||
    !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)
  )
    return reject("invalid_request", "Invalid coordinates");
  const { limit, codes } = options(c.req.query());
  const cells = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++)
      cells.push(
        "g:" +
          (Math.floor(lat * 200) + dy) +
          ":" +
          (Math.floor(lng * 100) + dx),
      );
  const read = store(c.env.INDEX);
  const points = await read(cells);
  const nearby = points
    .map((r) => ({
      ...result(r, codes),
      distance: distanceM(lat, lng, Number(r[7]), Number(r[8])),
    }))
    .filter((r) => r.distance <= 300)
    .sort(
      (a, b) =>
        a.distance - b.distance || a.source_id.localeCompare(b.source_id),
    );
  return c.json({
    latitude: lat,
    longitude: lng,
    results: nearby.slice(0, limit),
    ambiguous: nearby.length > 1 && nearby[0].distance === nearby[1].distance,
    source: source(await read.version()),
  });
});
app.get("/v1/autocomplete", async (c) => {
  const q = new URL(c.req.url).searchParams;
  rejectUnknown(q, ["address", "limit", "include"]);
  const address = validate(q.get("address"));
  const text = norm(address);
  if (text.length < 4)
    return reject("invalid_request", "Enter at least four street characters");
  const { limit, codes } = options(c.req.query());
  const read = store(c.env.INDEX);
  const rows = await read(["s:" + text.slice(0, 4)]);
  const places = rows
    .filter((r) => norm(r[0]).startsWith(text))
    .sort((a, b) => a.join().localeCompare(b.join(), "fi"));
  return c.json({
    address,
    ambiguous: places.length > 1,
    results: places.slice(0, limit).map(([street, pc, mun]) => ({
      matched_address: [street, pc].filter(Boolean).join(" "),
      match_level: "street",
      coordinates_level: null,
      ...(codes ? { codes: { postal_code: pc, municipality: mun } } : {}),
    })),
    source: source(await read.version()),
  });
});
export default app;
