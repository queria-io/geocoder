import { z } from "@hono/zod-openapi";
import { r2Store } from "./data/objects";
import { openFile, readWhere } from "./data/parquet";
import { follow, tableFiles } from "./data/snapshot";
import { cachedStore } from "./data/source";
import type { ForwardEnv } from "./forward";

export const PostalAddress = z
  .object({
    postal_code: z.string().regex(/^\d{7}$/),
    local_government_code: z.string().regex(/^\d{6}$/),
    kind: z
      .enum(["area", "office", "po_box"])
      .openapi({ description: "町域・ビル、大口事業所、私書箱の順" }),
    prefecture: z.string(),
    city: z.string(),
    town: z
      .string()
      .nullable()
      .openapi({ description: "注記を除いた町域。市区町村全域などは null" }),
    town_raw: z.string().nullable().openapi({ description: "適用範囲や階の注記を含む町域の原文" }),
    prefecture_kana: z.string().nullable(),
    city_kana: z.string().nullable(),
    town_kana: z.string().nullable(),
    building: z.string().nullable(),
    floor: z.string().nullable().openapi({ description: "原文の階表示。地階・階層不明は null" }),
    office_name: z.string().nullable(),
    office_name_kana: z.string().nullable(),
    address_detail: z
      .string()
      .nullable()
      .openapi({ description: "事業所の小字・丁目・番地等。私書箱を含む" }),
  })
  .openapi("PostalAddress");

type Candidate = z.infer<typeof PostalAddress>;
const columns = PostalAddress.keyof().options;
const order: (keyof Candidate)[] = [
  "local_government_code",
  "town_raw",
  "office_name",
  "address_detail",
  ...columns,
];
function compare(a: Candidate, b: Candidate) {
  for (const key of order) {
    const left = a[key],
      right = b[key];
    if (left === right) continue;
    if (left === null) return 1;
    if (right === null) return -1;
    return left < right ? -1 : 1;
  }
  return 0;
}

const prefix = "datasets/queria/zipcode/";
const table = "addresses.postal_addresses";

// 町字との対応がない郵便番号も含めるため、地域コード変換とは独立に郵便番号データのバージョンを取得する。
export async function postalAddresses(env: ForwardEnv, code: string) {
  const raw = r2Store(env.DATA, prefix);
  const store = env.CACHE
    ? cachedStore(raw, env.CACHE, "https://fdl.invalid/object/" + prefix, env.waitUntil)
    : raw;
  const current = follow(store, (version) => tableFiles(version, table), "latest", [table]);
  const { commit, value: files } = await current(() => {});
  if (!files?.length) throw Error("Missing postal address table");
  const results: Candidate[] = [];
  for (const ref of files) {
    const file = await openFile(store, ref.key, ref);
    const rows = await readWhere<unknown>(file, "postal_code", [code], columns);
    for (const row of rows) results.push(PostalAddress.parse(row));
  }
  return { results: results.sort(compare), version: commit };
}
