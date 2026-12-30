import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
type Street = {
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
type Point = { a: string; h: string; y: number; x: number };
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
function result(s: Street, p: Point, codes: boolean, exact: boolean) {
  return {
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
    source: { name: "BeSt", region: s.r, address_id: p.a },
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
    .replace(/^\s*(\d+[a-z+_0-9/-]*)\s*,\s*([^,]+),/i, "$2 $1,")
    .trim()
    .replace(/[,;\s]+/g, " ")
    .replace(/\s+(belgium|belgië|belgique|belgien)$/iu, "")
    .trim();
  if (/\b(postbus|boîte postale|postfach|po box)\b/iu.test(text))
    return { results: [] };
  const postal = text.match(/\s(?:B-)?([1-9]\d{3})(?:\s+(.+))?$/i);
  const body = (postal ? text.slice(0, postal.index) : text).replace(
    /\s+(?:bus|bo[iî]te|bte|box)\s+.+$/iu,
    "",
  );
  const match = body.match(/^(.+)\s+(\d+[a-z+_0-9/-]*)(?:\s+(.+))?$/i);
  const street = match?.[1] ?? body;
  const city = fold(postal?.[2] ?? match?.[3] ?? "");
  const house = match?.[2]?.toLowerCase();
  const streets = (await lookup<Street>(["n" + fold(street)])).filter(
    (s) =>
      (!postal || s.z === postal[1]) &&
      (!city ||
        [s.cn, s.cf, s.cd, s.pn, s.pf].some((n) => n && fold(n) === city)),
  );
  const candidates = streets.slice(0, 20);
  const hits = await Promise.all(
    candidates.map(async (s) => {
      const points = await lookup<Point>(["p" + s.id]);
      const exact = points.find((p) => p.h.toLowerCase() === house);
      return result(
        s,
        exact ?? points[Math.floor(points.length / 2)],
        codes,
        !!exact,
      );
    }),
  );
  const full = hits.filter((h) => h.match_level === "house_number");
  const list = full.length ? full : hits;
  return {
    results: list.slice(0, limit),
    ambiguous: list.length > 1 || streets.length > 20,
    truncated: streets.length > 20 || list.length > limit,
  };
}
export default {
  async fetch(req: Request, env: { INDEX: R2Bucket }) {
    const url = new URL(req.url),
      q = url.searchParams;
    if (url.pathname != "/v1/forward")
      return new Response(null, { status: 404 });
    const address = q.get("address");
    if (!address || address.length > 300)
      return Response.json({ error: "Invalid address" }, { status: 400 });
    return Response.json(
      await forward(
        await open(env.INDEX),
        address,
        q.get("include") === "codes",
      ),
    );
  },
};
