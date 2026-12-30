import { apiApp, reject, rows, type ApiBindings } from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import { distanceM } from "../../../worker/src/nearby";
import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
import snapshot from "./snapshot.generated";
import { planningKey, planned } from "./planning";
import { registerKey, registered } from "./registers";
import { selectStreet } from "./streets";
import { building } from "./designations";
import { completedHome, componentKey, estimated, homeKeys, rangeKey } from "./housing";
import { estate, completionKey } from "./estates";
import { components as towns } from "./housing-places.generated";
import { singleHouseName, namedContext, estateKey, unitVariant, house, compound, twoPlaces, streetInput } from "./house.mjs";
import { parseUnit, agrees } from "./postal.mjs";

type Env = ApiBindings & { INDEX: R2Bucket };
type Unit = {
  pc: string;
  latitude: number;
  longitude: number;
  district: string;
  pqi: number;
  member: string;
  record: bigint;
};

// One fixed snapshot per deployment. SDB only shares completed metadata reads.
const memory = new Map<string, unknown>();
function reader(bucket: R2Bucket) {
  const db = createClient(search, {
    memory,
    files: async (path: string) => (await bucket.get("gb/" + path))?.arrayBuffer() ?? null,
    range: async (path: string, offset: number, length: number) => {
      const block = await bucket.get("gb/" + path, { range: { offset, length } });
      if (!block) throw Error("Missing index block");
      return block.arrayBuffer();
    },
  });
  return {
    units: async (keys: string[]): Promise<Unit[]> => (await db).entries.lookup.many(keys),
    estates: async (key: string) => (await db).estates.lookup(key),
    homes: async (keys: string[]) => (await db).homes.lookup.many(keys),
    components: async (key: string) => (await db).components.lookup(key),
    ranges: async (key: string) => (await db).ranges.lookup(key),
    planning: async (key: string) => (await db).planning.lookup(key),
    register: async (key: string) => (await db).registers.lookup(key),
    streets: async (keys: string[]) => (await db).streets.lookup.many(keys),
    buildings: async (key: string) => (await db).premises.lookup(key),
  };
}

function result(u: Unit, codes: boolean) {
  const geo = snapshot.dataset === "Open Postcode Geo";
  const year = snapshot.version.slice(0, 4);
  const postcode = u.pc.slice(0, -3) + " " + u.pc.slice(-3);
  return {
    matched_address: postcode,
    latitude: u.latitude,
    longitude: u.longitude,
    match_level: "postcode",
    coordinates_level: "postcode",
    ambiguity: "Premises within this postal unit are unresolved",
    source: {
      dataset: snapshot.dataset,
      version: snapshot.version,
      archive_sha256: snapshot.sha256,
      member: u.member,
      record: Number(u.record),
      quality: u.pqi,
      attribution: [
        "Contains OS data © Crown copyright and database right " + year,
        "Contains Royal Mail data © Royal Mail copyright and Database right " + year,
        "Contains National Statistics data © Crown copyright and database right " + year,
      ].join(". "),
    },
    ...(codes ? { codes: { postcode, admin_district_code: geo ? null : u.district } } : {}),
  };
}

function validate(x: unknown) {
  if (typeof x !== "string" || !x.trim() || x.length > 250)
    return reject("invalid_request", "Pass an address of 1 to 250 characters");
  return x;
}
function include(x: unknown) {
  if (x !== undefined && x !== "codes") reject("invalid_request", "Use include=codes");
  return x === "codes";
}
function forward(env: Env, codes: boolean) {
  let read: ReturnType<typeof reader> | undefined;
  const pending = new Map<string, Promise<Unit[]>>();
  return async (address: string) => {
    const parsed = parseUnit(address);
    const query = house(address, parsed) ?? compound(address, parsed);
    const road = parsed ? null : streetInput(address);
    const label = parsed ? parsed.before.replace(/[, ]+$/, "") : address;
    const key = registerKey(label);
    const planning = planningKey(label);
    const asset = estateKey(label, parsed?.code) ?? completionKey(label, parsed?.code);
    const homes = homeKeys(label, parsed?.code);
    const single = !parsed && singleHouseName(address, towns);
    const compact = !parsed && componentKey(label);
    const variant = !parsed && unitVariant(label);
    if (!parsed && !query && !road && !key && !planning && !homes.length && !variant && !compact && !single && !asset) return { address, results: [] };
    const store = (read ??= reader(env.INDEX));
    let lookup: Promise<Unit[]> | undefined;
    if (parsed) {
      lookup = pending.get(parsed.code);
      if (!lookup) {
        lookup = store.units(["P:" + parsed.code]);
        pending.set(parsed.code, lookup);
      }
    }
    const [units, points, hits, plans, completions, assets] = await Promise.all([
      lookup ?? [],
      query ? store.buildings(query.k) : [],
      key ? store.register(key) : [],
      planning ? store.planning(planning) : [],
      homes.length ? store.homes(homes) : [],
      asset ? store.estates(asset) : [],
    ]);
    const unit = units.find(
      (u) => parsed && agrees(parsed, snapshot.dataset === "Open Postcode Geo" ? u.district : null),
    );
    const postal = unit ? result(unit, codes) : undefined;
    const hit = hits.length === 1 ? hits[0] : undefined;
    if (hit?.uprn && (!parsed || (unit && hit.pc === parsed.code)))
      return { address, results: [registered(hit, codes)] };
    const plan = plans.length === 1 ? plans[0] : undefined;
    if (plan?.uprn && (!parsed || (unit && plan.pc === parsed.code)))
      return { address, results: [planned(plan, codes)] };
    const eligible = completions.filter((r) => parsed ? unit && r.pc === parsed.code : r.located);
    if (eligible.length === 1)
      return { address, results: [completedHome(eligible[0], codes)] };
    if (query && (!parsed || unit)) {
      const nearby = points.filter((p) => {
        if (!unit) return p.locality && p.locality === query.place;
        if (p.k.startsWith("Q:") && p.locality !== query.place) return false;
        if (p.country === "Northern Ireland") return false;
        if (snapshot.dataset === "Open Postcode Geo" && unit.district !== p.country) return false;
        return distanceM(unit.latitude, unit.longitude, p.latitude, p.longitude) <= 100;
      });
      if (nearby.length) {
        nearby.sort((a, b) => {
          if (unit) {
            const distance = (p: typeof a) =>
              distanceM(unit.latitude, unit.longitude, p.latitude, p.longitude);
            const delta = distance(a) - distance(b);
            if (delta) return delta;
          }
          return a.reference.localeCompare(b.reference);
        });
        return {
          address,
          results: nearby.slice(0, 5).map((p) => building(p, codes, postal, nearby.length > 1)),
        };
      }
    }
    if (!parsed && query?.k.startsWith("Q:")) {
      const alternate = twoPlaces(address);
      if (alternate) {
        const candidates = (await store.buildings(alternate.k)).filter(
          (p) => p.locality && alternate.places.includes(p.locality),
        );
        if (candidates.length === 1 && candidates[0].reference.startsWith("LLPG/")) {
          const match = building(candidates[0], codes, undefined, false);
          return {
            address,
            results: [{
              ...match,
              evidence: "number_street_one_of_two_localities",
              ambiguity: "Only one locality verified against the 2023 council register.",
            }],
          };
        }
      }
    }
    if (assets.length === 1 && (!parsed || (unit && assets[0].pc === parsed.code && assets[0].file !== "assets.xlsx")))
      return { address, results: [estate(assets[0], codes)] };
    if (!parsed && plan) return { address, results: [planned(plan, codes)] };
    if (!parsed && hit) return { address, results: [registered(hit, codes)] };
    if (compact) {
      const matches = await store.components(compact);
      if (matches.length === 1) {
        const row = matches[0];
        if (compact.startsWith("U:")) {
          const canonical = house(row.title + ", " + row.locality, null);
          const match = building({ ...row, k: canonical?.k ?? "Q:" + compact }, codes, undefined, false);
          return { address, results: [{ ...match, evidence: "register_full_label_without_commas" }] };
        }
        const match = building({ ...row, k: "Q:" + compact }, codes, undefined, false);
        return { address, results: [{ ...match, evidence: "register_components_compact" }] };
      }
    }
    if (variant) {
      const alt = compound(variant, null);
      if (alt && alt.k !== query?.k) {
        const matches = (await store.buildings(alt.k)).filter(
          (p) => p.reference.startsWith("LLPG/") && p.locality === alt.place,
        );
        if (matches.length === 1)
          return { address, results: [building(matches[0], codes, undefined, false)] };
      }
    }
    if (!parsed && query?.k.startsWith("Q:")) {
      const context = namedContext(address, towns);
      if (context) {
        const matches = await store.components(context);
        if (matches.length === 1) {
          const row = matches[0];
          const match = building({ ...row, k: "N:" + context.slice(2) }, codes, undefined, false);
          return { address, results: [{
            ...match,
            evidence: "register_name_with_nearby_locality",
            ambiguity: "Name and first locality match the council register. The last place is nearby, not a verified postal town.",
          }] };
        }
      }
    }
    if (single) {
      const matches = await store.components(single);
      if (matches.length === 1) {
        const row = matches[0];
        const match = building({ ...row, k: "N:" + single.slice(2) }, codes, undefined, false);
        return { address, results: [{
          ...match,
          evidence: single.startsWith("Y:") ? "single_name_with_nearby_locality" : "single_name_locality",
          ambiguity: "Unique house name in the selected register only. Any second place is nearby, not a verified postal town.",
        }] };
      }
    }
    const range = !parsed && rangeKey(query);
    if (range) {
      const guesses = await store.ranges(range);
      if (guesses.length === 1) return { address, results: [estimated(guesses[0], codes)] };
    }
    if (road) {
      const candidate = selectStreet(await store.streets(road.keys), road.keys, codes);
      if (candidate) return { address, results: [candidate] };
    }
    return { address, results: postal ? [postal] : [] };
  };
}

const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: Env }>("geocoder", undefined, {
  units: { [batch]: (body, query) => rows(body.addresses ?? query.getAll("address"), 25) },
});
app.get("/v1/forward", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, ["address", "include"]);
  return c.json(
    await forward(c.env, include(c.req.query("include")))(validate(c.req.query("address"))),
  );
});
app.on(["POST", "GET"], batch, async (c) => {
  const query = new URL(c.req.url).searchParams;
  const post = c.req.method === "POST";
  rejectUnknown(query, post ? [] : ["address", "include"]);
  const body = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!body || typeof body !== "object" || Array.isArray(body))
    return reject("invalid_request", "Expected a JSON object");
  if (post) rejectUnknown(body, ["addresses", "include"]);
  const list = post ? body.addresses : query.getAll("address");
  if (!Array.isArray(list) || !rows(list, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  return c.json({
    results: await mapLimit(list.map(validate), 4, forward(c.env, include(body.include))),
  });
});
app.get("/v1/reverse", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, ["latitude", "longitude", "include"]);
  const q = c.req.query(),
    codes = include(q.include);
  const lat = Number(q.latitude),
    lon = Number(q.longitude);
  if (
    !q.latitude?.trim() ||
    !q.longitude?.trim() ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  )
    return reject("invalid_request", "Invalid coordinates");
  if (lat < 48 || lat > 62 || lon < -10 || lon > 4) return c.json({ results: [] });
  const keys = [];
  for (const i of [-1, 0, 1])
    for (const j of [-1, 0, 1])
      keys.push("G:" + (Math.floor(lat * 100) + i) + ":" + (Math.floor(lon * 100) + j));
  const units = await reader(c.env.INDEX).units(keys);
  const results = units
    .map((u) => ({ u, distance: distanceM(lat, lon, u.latitude, u.longitude) }))
    .filter((r) => r.distance <= 500)
    .sort((a, b) => a.distance - b.distance || a.u.pc.localeCompare(b.u.pc));
  return c.json({
    results: results.slice(0, 5).map(({ u, distance }) => ({ ...result(u, codes), distance })),
  });
});
app.get("/v1/autocomplete", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, ["address", "include", "limit"]);
  const q = c.req.query(),
    codes = include(q.include);
  const prefix = validate(q.address).replace(/\s/g, "").toUpperCase();
  const limit = Number(q.limit ?? 10);
  if (!Number.isInteger(limit) || limit < 1 || limit > 20 || !/^[A-Z][A-Z0-9]{1,6}$/.test(prefix))
    return reject("invalid_request", "Pass a postcode prefix and limit 1 to 20");
  const units = await reader(c.env.INDEX).units(["A:" + prefix]);
  return c.json({
    address: q.address,
    results: units
      .sort((a, b) => a.pc.localeCompare(b.pc))
      .slice(0, limit)
      .map((u) => result(u, codes)),
  });
});
export default app;
