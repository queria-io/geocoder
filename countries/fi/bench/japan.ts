import { indexManifest, openIndex } from "../../../worker/src/data/indexed";
import { search } from "../../../worker/src/sdb.generated";
import { r2Store } from "@queria-io/fdl";
import { INDEX_PREFIX } from "../../../worker/src/data/index-prefix";
export default {
  async fetch(req: Request, env: any) {
    const bucket = env.INDEX;
    const manifest = await indexManifest(bucket);
    const result = await openIndex(
      bucket,
      manifest,
      r2Store(bucket, INDEX_PREFIX),
    )().rows("town", ["131016"]);
    return Response.json({ n: result.length });
  },
};
