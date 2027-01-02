// Control for SDB transport only. The Japanese fixture has two town records.
import { indexManifest, openIndex } from "../../../worker/src/data/indexed";
import { r2Store } from "@queria-io/fdl";
import { INDEX_PREFIX } from "../../../worker/src/data/index-prefix";
export default {
  async fetch(_req: Request, env: { INDEX: R2Bucket }) {
    const bucket = env.INDEX;
    const manifest = await indexManifest(bucket);
    const table = openIndex(bucket, manifest, r2Store(bucket, INDEX_PREFIX))();
    const rows = await table.rows("town", ["131016"]);
    if (rows.length !== 2) throw Error("Unexpected fixture");
    return Response.json({ results: rows });
  },
};
