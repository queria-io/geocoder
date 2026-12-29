import { apiApp, reject, rows, type ApiBindings } from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import { distanceM } from "../../../worker/src/nearby";
import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
import { postal } from "./postal.mjs";

type Env = ApiBindings & { INDEX: R2Bucket };
type Unit = {
  postcode: string; latitude: number; longitude: number; district: string;
  pqi: number; version: string; sha256: string; member: string; record: number;
};

function reader(bucket: R2Bucket) {
  const db = createClient(search, {
    memory: new Map<string, unknown>(),
    files: async (path: string) => (await bucket.get("gb/" + path))?.arrayBuffer() ?? null,
    range: async (path: string, offset: number, length: number) => {
      const block = await bucket.get("gb/" + path, { range: { offset, length } });
      if (!block) throw Error("Missing index block");
      return block.arrayBuffer();
    },
  });
  return async (keys: string[]): Promise<Unit[]> =>
    (await (await db).entries.lookup.many(keys)).map(({ v }) => JSON.parse(v));
}

function result(u: Unit, codes: boolean) {
  const year = u.version.slice(0, 4);
  const postcode = u.postcode.slice(0,-3) + " " + u.postcode.slice(-3);
  return {
    matched_address: postcode, latitude: u.latitude, longitude: u.longitude,
    match_level: "postcode", coordinates_level: "postcode",
    ambiguity: "Premises within this postal unit are unresolved",
    source: {
      dataset: "Code-Point Open", version: u.version, archive_sha256: u.sha256,
      member: u.member, record: u.record, pqi: u.pqi,
      attribution: [
        "Contains OS data © Crown copyright and database right " + year,
        "Contains Royal Mail data © Royal Mail copyright and Database right " + year,
        "Contains National Statistics data © Crown copyright and database right " + year,
      ].join(". "),
    },
    ...(codes ? { codes: { postcode, admin_district_code: u.district } } : {}),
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
  return async (address: string) => {
    const code = postal(address);
    const units = code ? await (read ??= reader(env.INDEX))(["P:" + code]) : [];
    return { address, results: units.map(u => result(u, codes)) };
  };
}

const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: Env }>("geocoder", undefined, {
  units: { [batch]: (body, query) => rows(body.addresses ?? query.getAll("address"), 25) },
});
app.get("/v1/forward", async c => {
  rejectUnknown(new URL(c.req.url).searchParams, ["address","include"]);
  return c.json(await forward(c.env, include(c.req.query("include")))(validate(c.req.query("address"))));
});
app.on(["POST","GET"], batch, async c => {
  const query = new URL(c.req.url).searchParams;
  const post = c.req.method === "POST";
  rejectUnknown(query, post ? [] : ["address","include"]);
  const body = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!body || typeof body !== "object" || Array.isArray(body))
    return reject("invalid_request", "Expected a JSON object");
  if (post) rejectUnknown(body, ["addresses","include"]);
  const list = post ? body.addresses : query.getAll("address");
  if (!Array.isArray(list) || !rows(list,25)) return reject("invalid_request","Pass 1 to 25 addresses");
  return c.json({ results: await mapLimit(list.map(validate), 4, forward(c.env,include(body.include))) });
});
app.get("/v1/reverse", async c => {
  rejectUnknown(new URL(c.req.url).searchParams, ["latitude","longitude","include"]);
  const q = c.req.query(), codes = include(q.include);
  const lat = Number(q.latitude), lon = Number(q.longitude);
  if (!q.latitude?.trim() || !q.longitude?.trim() || !Number.isFinite(lat) || !Number.isFinite(lon)
      || Math.abs(lat)>90 || Math.abs(lon)>180)
    return reject("invalid_request","Invalid coordinates");
  if (lat < 48 || lat > 62 || lon < -10 || lon > 4) return c.json({results:[]});
  const keys = [];
  for (const i of [-1,0,1]) for (const j of [-1,0,1])
    keys.push("G:" + (Math.floor(lat*100)+i) + ":" + (Math.floor(lon*100)+j));
  const units = await reader(c.env.INDEX)(keys);
  const results = units.map(u => ({...result(u,codes), distance_m:distanceM(lat,lon,u.latitude,u.longitude)}))
    .filter(r => r.distance_m <= 500)
    .sort((a,b) => a.distance_m-b.distance_m || a.matched_address.localeCompare(b.matched_address));
  return c.json({results:results.slice(0,5)});
});
app.get("/v1/autocomplete", async c => {
  rejectUnknown(new URL(c.req.url).searchParams, ["address","include","limit"]);
  const q = c.req.query(), codes = include(q.include);
  const prefix = validate(q.address).replace(/\s/g,"").toUpperCase();
  const limit = Number(q.limit ?? 10);
  if (!Number.isInteger(limit) || limit < 1 || limit > 20 || !/^[A-Z][A-Z0-9]{1,6}$/.test(prefix))
    return reject("invalid_request","Pass a postcode prefix and limit 1 to 20");
  const units = await reader(c.env.INDEX)(["A:" + prefix]);
  return c.json({address:q.address, results:units.sort((a,b) => a.postcode.localeCompare(b.postcode))
    .slice(0,limit).map(u => result(u,codes))});
});
export default app;
