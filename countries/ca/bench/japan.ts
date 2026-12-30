// Storage-only control using the Japanese Worker's own test fixture.
import { indexManifest, openIndex } from "../../../worker/src/data/indexed";
import { INDEX_PREFIX } from "../../../worker/src/data/index-prefix";
import { r2Store } from "@queria-io/fdl";
let bucket: R2Bucket;
export default {
  async fetch(request: Request, env: { FILES: Fetcher }) {
    bucket ??= {
      get: async (key: string, options?: R2GetOptions) => {
        const range = options?.range;
        const q =
          range && "offset" in range
            ? "?o=" + range.offset + "&n=" + range.length
            : "";
        return env.FILES.fetch("https://local/" + key + q);
      },
    } as unknown as R2Bucket;
    const reader = openIndex(
      bucket,
      await indexManifest(bucket),
      r2Store(bucket, INDEX_PREFIX),
    )();
    const results = await reader.rows("town", ["131016"]);
    return Response.json({ results });
  },
};
