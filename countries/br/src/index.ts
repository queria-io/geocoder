import { mapLimit } from "../../../worker/src/limit";
import { distanceM } from "../../../worker/src/nearby";
import { postal, norm } from "./search";
import { apiApp, reject, rows, type ApiBindings } from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { forward, open, type Bucket } from "./search";
const source = {
  address_points: {
    dataset: "IBGE CNEFE 2022, standardized and aggregated by Ipea",
    version: "v0.5.0",
    attribution:
      "Pereira RH M and Herszenhut D (2025), geocodebr. Copyright (c) 2026 Instituto de Pesquisa Econômica Aplicada (Ipea) and the padronizacao_cnefe authors. MIT https://github.com/ipea/padronizacao_cnefe/blob/b9f437998af74cf565177ef6456c077fdddf6643/LICENSE.md",
  },
  roads: {
    dataset: "Eixos de Logradouros",
    version: "2021-12-21",
    attribution:
      "Prefeitura Municipal de Porto Alegre, USIG/CGIU/SMAMS • CC BY • reprojected and interpolated • https://dadosabertos.poa.br/dataset/eixos-de-logradouros",
  },
  dataset: "GeoNames BR.zip",
  version: "b869f2d498c85759d188ec165818a10e509e4fe585a36387411c01a65af7efe4",
  attribution:
    "GeoNames https://www.geonames.org/ • normalized postal records • https://creativecommons.org/licenses/by/4.0/",
};
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: ApiBindings & { INDEX: Bucket } }>("geocoder", undefined, {
  units: { [batch]: (body, query) => rows(body.addresses ?? query.getAll("address"), 25) },
});
function validate(x: unknown) {
  if (typeof x !== "string" || !x.trim() || x.length > 250)
    return reject("invalid_request", "Pass an address of 1 to 250 characters");
  return x;
}
function options(p: Record<string, unknown>) {
  const limit = Number(p.limit ?? 1);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (p.include !== undefined && p.include !== "codes")
  )
    return reject("invalid_request", "Use limit 1 to 20 and include=codes");
  return { limit, codes: p.include === "codes" };
}
app.get("/v1/forward", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, ["address", "include", "limit"]);
  const { limit, codes } = options(c.req.query());
  const address = validate(c.req.query("address"));
  return c.json({ ...(await forward(await open(c.env.INDEX), address, codes, limit)), source });
});
app.on(["POST", "GET"], batch, async (c) => {
  const post = c.req.method === "POST";
  const query = new URL(c.req.url).searchParams;
  rejectUnknown(query, post ? [] : ["address", "limit", "include"]);
  const data = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!data || typeof data !== "object" || Array.isArray(data))
    return reject("invalid_request", "Expected an object");
  if (post) rejectUnknown(data, ["addresses", "limit", "include"]);
  const list = post ? data.addresses : query.getAll("address");
  if (!Array.isArray(list) || !rows(list, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  const { codes, limit } = options(data);
  const inputs = list.map(validate);
  const db = await open(c.env.INDEX);
  return c.json({
    results: await mapLimit(inputs, 4, (a) => forward(db, a, codes, limit)),
    source,
  });
});
app.get("/v1/reverse", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, ["latitude", "longitude", "include", "limit"]);
  const p = c.req.query(),
    { codes, limit } = options(p);
  const lat = Number(p.latitude),
    lng = Number(p.longitude);
  if (!p.latitude?.trim() || !p.longitude?.trim() || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180))
    return reject("invalid_request", "Expected valid coordinates");
  const keys = [];
  for (let y = -1; y <= 1; y++)
    for (let x = -1; x <= 1; x++)
      keys.push("g:" + (Math.floor(lat * 2) + y) + ":" + (Math.floor(lng * 2) + x));
  const db = await open(c.env.INDEX);
  const hits = (await (await db()).entries.lookup.many(keys))
    .map(({ v }) => {
      const point = postal(v, codes);
      return {
        ...point,
        distance: distanceM(lat, lng, point.latitude, point.longitude),
        match_level: "nearest_postal_place",
      };
    })
    .filter((p) => p.distance <= 40000)
    .sort((a, b) => a.distance - b.distance);
  return c.json({
    latitude: lat,
    longitude: lng,
    results: hits.slice(0, limit),
    ambiguous: hits.length > 1 && hits[0].distance === hits[1].distance,
    source,
  });
});
app.get("/v1/autocomplete", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, ["address", "include", "limit"]);
  const { codes, limit } = options({ limit: 10, ...c.req.query() });
  const address = validate(c.req.query("address"));
  const prefix = norm(address);
  if (prefix.length < 3) return reject("invalid_request", "Type at least three characters");
  const db = await open(c.env.INDEX);
  const hits = (await (await db()).entries.lookup.many(["p:" + prefix])).map(({ v }) => ({
    ...postal(v, codes),
    match_level: "place_prefix",
  }));
  hits.sort((a, b) => a.formatted_address.localeCompare(b.formatted_address, "pt"));
  return c.json({ address, results: hits.slice(0, limit), ambiguous: hits.length > 1, source });
});
export default app;
