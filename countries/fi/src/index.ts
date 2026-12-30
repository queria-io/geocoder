import {
  apiApp,
  reject,
  rows,
  type ApiBindings,
} from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { store, type Bucket } from "./store";
import { forward } from "./forward";
type Env = ApiBindings & { INDEX: Bucket };
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: Env }>("geocoder", undefined, {
  units: {
    [batch]: (body, query) =>
      rows(body.addresses ?? query.getAll("address"), 25),
  },
});
const source = {
  dataset: "Syke Ryhti",
  version: "2026-09-30",
  license: "https://creativecommons.org/licenses/by/4.0/",
  changes: "Selected fields, normalized keys and rounded coordinates",
};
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
function validate(s: unknown) {
  if (typeof s !== "string" || !s.trim() || s.length > 250)
    return reject("invalid_request", "Expected 1 to 250 characters");
  return s;
}
app.get("/v1/forward", async (c) => {
  const query = new URL(c.req.url).searchParams;
  rejectUnknown(query, ["address", "limit", "include"]);
  const { codes, limit } = options(c.req.query());
  const address = validate(query.get("address"));
  return c.json({
    ...(await forward(store(c.env.INDEX), address, codes, limit)),
    source,
  });
});
export default app;
