// 住所の照合で行を絞って読む表 (町字・照合の区域・町名の索引と、番号を引く地番・住居表示・照合の索引の番号) を、
// SDB の索引 (../../sdb.config.ts) から引く。データセットの Parquet から引くと、1 つのキーのために行グループ
// (数千〜3 万行) を丸ごと展開する。索引はキーの順に並べた行を小さいブロックに分けてあり、引くキーのブロックだけを読んで展開する
import { retryOnce, type Store } from "@queria-io/fdl-files";
import { createClient, loadManifest, type Manifest } from "static-db-builder/client";

import { search } from "../sdb.generated";
import { INDEX_PREFIX } from "./index-prefix";
import { parcelGroup } from "./parcel-groups";
import type { TableName } from "./source";

type Row = Record<string, unknown>;

/**
 * 索引から引く表と、同じキーの行の並び。データセットの表 (models/main/mart/) と同じにする
 * (同じ番号に優先順の同じ点が 2 つあるときなど、Worker は先の行を使う)
 */
const ORDER = {
  town: ["street_address_id"],
  match_area: ["name", "street_address_id"],
  town_name: ["name", "local_government_code", "chome", "small_administrative_unit"],
  parcel: ["land_id"],
  rsdtdsp: ["block_id", "residence_id", "residence_branch_id"],
  match_number: ["number", "rank", "latitude", "longitude"],
  match_residence_exact: ["number", "rank", "latitude", "longitude"],
} as const satisfies Partial<Record<TableName, readonly string[]>>;

export type IndexedTable = keyof typeof ORDER;
export const isIndexed = (name: TableName): name is IndexedTable => name in ORDER;

/**
 * 表 name の、キーが keys のどれかの行。同じブロックにあるキーは、ブロックを 1 回だけ読んで展開する。
 * 同じキーの行の並びは ORDER のとおりで、キーどうしの並びは決めない。キーは town・match_area が市区町村コード、town_name が name_key、
 * parcel・rsdtdsp が street_address_code、ほかは area_id。列はデータセットの名前
 */
export type Indexed = {
  rows: (name: IndexedTable, keys: readonly (string | number)[]) => Promise<Row[]>;
  /** 町字 1 つの行 (キーは street_address_code)。市区町村の町字を丸ごと読まずに済む */
  town: (code: string) => Promise<Row | null>;
  /** 市区町村 city の行を表 name から引く前に、ブロックの一覧だけを読んでおく (ほかの読みと並べる) */
  prepare: (name: IndexedTable, city: string) => Promise<unknown>;
};

const filesOf = (bucket: R2Bucket) => async (path: string) =>
  (await retryOnce(() => bucket.get(INDEX_PREFIX + path)))?.arrayBuffer() ?? null;

/** isolate に残す範囲の合計。近いキーは同じブロックにあり、続けて引くことが多い */
const RECENT_LIMIT = 8_000_000;

/** 読んだ範囲を、新しい順に RECENT_LIMIT まで isolate に残す。索引のファイルは書いたあとは変わらない */
const recentRanges = (range: Store["range"]): Store["range"] => {
  const kept = new Map<string, ArrayBuffer>();
  let total = 0;
  return async (path, offset, length) => {
    const key = `${path}:${offset}:${length}`;
    const hit = kept.get(key);
    // 読み終えた値だけを残す (読んでいる途中の Promise を別のリクエストに渡さない)
    const bytes = hit ?? (await range(path, offset, length));
    total -= kept.get(key)?.byteLength ?? 0;
    kept.delete(key);
    kept.set(key, bytes);
    total += bytes.byteLength;
    for (const [oldest, { byteLength }] of kept) {
      if (total <= RECENT_LIMIT) break;
      kept.delete(oldest);
      total -= byteLength;
    }
    return bytes;
  };
};

/** 使用中のバージョンを覚える。バケットごとに 1 つ */
const memories = new WeakMap<R2Bucket, Map<string, unknown>>();

/** 使用中の索引の目録。sourceVersion は、索引を作ったデータセットのバージョンの ID。1 分ごとに確かめ直す */
export const indexManifest = (bucket: R2Bucket): Promise<Manifest> => {
  const memory = memories.get(bucket) ?? new Map<string, unknown>();
  memories.set(bucket, memory);
  return loadManifest(search, { files: filesOf(bucket), memory });
};

/** 値の無い行は後にする。rsdtdsp だけは、街区だけの行 (住居の ID が無い) を先にする */
const compare = (a: unknown, b: unknown, nullsFirst: boolean): number => {
  if (a === b) return 0;
  if (a === null) return nullsFirst ? -1 : 1;
  if (b === null) return nullsFirst ? 1 : -1;
  return (a as string | number) < (b as string | number) ? -1 : 1;
};

const sorted = (name: IndexedTable, rows: readonly Row[]): Row[] =>
  rows.toSorted((a, b) => {
    for (const column of ORDER[name]) {
      const order = compare(a[column], b[column], name === "rsdtdsp");
      if (order !== 0) return order;
    }
    return 0;
  });

/** 町字・地番・住居表示の索引は町字の列を street_address_code だけ持つ。市区町村コード (6 桁) と町字 ID の列に戻す */
const withTown = <T extends { street_address_code: string }>(rows: readonly T[]): Row[] =>
  rows.map((r) => ({
    ...r,
    local_government_code: r.street_address_code.slice(0, 6),
    street_address_id: r.street_address_code.slice(6),
  }));

/**
 * 索引を開く口。どのブロックにどのキーがあるかの一覧 (表ごとに 1 ファイル、地番は 1 つで 3 万ブロック) は、その表を
 * 初めて引くときに読む。読み終えた一覧と範囲だけを isolate に残し、読んでいる途中の Promise を別のリクエストに
 * 渡さないよう、返す関数を問い合わせごとに 1 回呼んで使う。store は bucket を読む口 (拠点のキャッシュを通せる)
 */
export const openIndex = (
  bucket: R2Bucket,
  manifest: Manifest,
  store: Pick<Store, "range">,
): (() => Indexed) => {
  const io = {
    files: filesOf(bucket),
    range: recentRanges(store.range),
    manifest,
    memory: new Map<string, unknown>(),
  };
  return () => {
    let opened: Promise<Reader> | undefined;
    const reader = () => (opened ??= readerOf(io));
    return {
      rows: async (name, keys) => sorted(name, await (await reader()).rows[name](keys)),
      town: async (code) => (await reader()).town(code),
      prepare: async (name, city) => (await reader()).prepare(name, city),
    };
  };
};

type Reader = {
  rows: Record<IndexedTable, (keys: readonly (string | number)[]) => Promise<Row[]>>;
  town: Indexed["town"];
  prepare: Indexed["prepare"];
};

const readerOf = async (io: Parameters<typeof createClient>[1]): Promise<Reader> => {
  const db = await createClient(search, io);
  const parcels = [db.parcels_0, db.parcels_1, db.parcels_2, db.parcels_3] as const;
  const rows: Reader["rows"] = {
    town: async (keys) => withTown(await db.towns.byCity.many(keys.map(String))),
    match_area: (keys) => db.index_area.byCity.many(keys.map(String)),
    town_name: (keys) => db.index_town_name.byKey.many(keys.map(String)),
    parcel: async (keys) => {
      const groups = Map.groupBy(keys.map(String), parcelGroup);
      const found = await Promise.all(
        [...groups].map(([g, codes]) => parcels[g].byTown.many(codes)),
      );
      return withTown(found.flat());
    },
    rsdtdsp: async (keys) => withTown(await db.residential_addresses.byTown.many(keys.map(String))),
    match_number: (keys) => db.index_number.byArea.many(keys.map(BigInt)),
    match_residence_exact: (keys) => db.index_residence_exact.byArea.many(keys.map(BigInt)),
  };
  return {
    rows,
    town: async (code) => withTown(await db.towns.byTown(code))[0] ?? null,
    // どのキーよりも前の値を引くと、一覧だけを読む
    prepare: (name, city) => {
      if (name === "parcel") return parcels[parcelGroup(city)].byTown("");
      return rows[name]([name === "match_number" || name === "match_residence_exact" ? 0 : ""]);
    },
  };
};
