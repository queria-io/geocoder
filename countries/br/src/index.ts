import { apiApp, reject, rows, type ApiBindings } from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { forward, open, type Bucket } from "./search";
const source = {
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
export default app;
