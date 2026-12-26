// 住所の照合で行を絞って読む表 (町字・照合の区域・町名の索引と、番号を引く地番・住居表示・照合の索引の番号) を、
// SDB の索引 (../../sdb.config.ts) から引く。データセットの Parquet から引くと、1 つのキーのために行グループ
// (数千〜3 万行) を丸ごと展開する。索引はキーの順に並べた行を小さいブロックに分けてあり、引くキーのブロックだけを読んで展開する
import { retryOnce, type Store } from "@queria-io/fdl";
import { createClient, loadManifest, type Manifest } from "static-db-builder/client";

import { search } from "../sdb.generated";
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
 * 表 name の、キーが key の行。キーは town・match_area が市区町村コード、town_name が name_key、
 * parcel・rsdtdsp が street_address_code、ほかは area_id。列はデータセットの名前
 */
export type Indexed = {
  rows: (name: IndexedTable, key: string | number) => Promise<Row[]>;
  /** 市区町村 city の行を表 name から引く前に、ブロックの一覧だけを読んでおく (ほかの読みと並べる) */
  prepare: (name: IndexedTable, city: string) => Promise<unknown>;
};

/** 使用中のバージョンを R2 で確かめ直す間隔 */
const MAX_AGE = 60_000;

const filesOf = (bucket: R2Bucket) => async (path: string) =>
  (await retryOnce(() => bucket.get(path)))?.arrayBuffer() ?? null;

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

let cached: { bucket: R2Bucket; manifest: Manifest; at: number } | undefined;

/** 使用中の索引の目録。sourceVersion は、索引を作ったデータセットのバージョンの ID */
export const indexManifest = async (bucket: R2Bucket): Promise<Manifest> => {
  if (cached?.bucket === bucket && Date.now() - cached.at < MAX_AGE) return cached.manifest;
  const at = Date.now();
  // 読み終えた値だけを覚える (読んでいる途中の Promise を別のリクエストに渡さない)。
  // 確かめ直しに失敗したら、前のバージョンを使い続ける
  const manifest = await loadManifest(search.destination, filesOf(bucket)).catch((e: unknown) => {
    if (cached?.bucket === bucket) return cached.manifest;
    throw e;
  });
  cached = { bucket, manifest, at };
  return manifest;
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

/** 地番と住居表示の索引は町字の列を street_address_code だけ持つ。市区町村コード (6 桁) と町字 ID の列に戻す */
const withTown = (rows: readonly Row[], code: string): Row[] => {
  const town = { local_government_code: code.slice(0, 6), street_address_id: code.slice(6) };
  return rows.map((r) => ({ ...r, ...town }));
};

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
      rows: async (name, key) => sorted(name, await (await reader()).rows[name](key)),
      prepare: async (name, city) => (await reader()).prepare(name, city),
    };
  };
};

type Reader = {
  rows: Record<IndexedTable, (key: string | number) => Promise<Row[]>>;
  prepare: Indexed["prepare"];
};

const readerOf = async (io: Parameters<typeof createClient>[1]): Promise<Reader> => {
  const db = await createClient(search, io);
  const parcels = [db.parcels_0, db.parcels_1, db.parcels_2, db.parcels_3] as const;
  const rows: Reader["rows"] = {
    town: (key) => db.towns.byCity(String(key)),
    match_area: (key) => db.index_area.byCity(String(key)),
    town_name: (key) => db.index_town_name.byKey(String(key)),
    parcel: async (key) =>
      withTown(await parcels[parcelGroup(String(key))].byTown(String(key)), String(key)),
    rsdtdsp: async (key) =>
      withTown(await db.residential_addresses.byTown(String(key)), String(key)),
    match_number: (key) => db.index_number.byArea(BigInt(key)),
    match_residence_exact: (key) => db.index_residence_exact.byArea(BigInt(key)),
  };
  return {
    rows,
    // どのキーよりも前の値を引くと、一覧だけを読む
    prepare: (name, city) => {
      if (name === "parcel") return parcels[parcelGroup(city)].byTown("");
      return rows[name](name === "match_number" || name === "match_residence_exact" ? 0 : "");
    },
  };
};
