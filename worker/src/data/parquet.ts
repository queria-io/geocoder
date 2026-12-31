// 直下のデータセットの Parquet を、R2 (data.queria.io) から Range で読む。表は都道府県・
// 市区町村ごとのファイルに分かれ、ファイルの中は lg_code などの列の順に並べてある。フッターの行グループごとの
// その列の最小・最大で、値が入る行グループだけを読む。DuckDB もカタログも使わない
import {
  parquetMetadataAsync,
  parquetReadObjects,
  rowIndex,
  type AsyncBuffer,
  type FileMetaData,
} from "hyparquet";
import { compressors } from "hyparquet-compressors";
import type { DataFile } from "./snapshot";
import type { Store } from "./objects";

export type FooterCache = {
  get(key: string): Promise<ArrayBuffer | undefined>;
  put(key: string, bytes: ArrayBuffer): Promise<void>;
};
type Options = { cache?: FooterCache; onRead?: (bytes: number, ms: number) => void };
export type ParquetFile = {
  file: AsyncBuffer;
  metadata: FileMetaData;
  names: Map<string, string>;
  deleted?: Set<bigint>;
};

// Geocoder は ZSTD の Parquet を使う。Snappy の場合は Hyparquet の JS 実装に任せる。
const codecs = { ZSTD: compressors.ZSTD };

function buffer(store: Store, key: string, byteLength: number, { onRead }: Options): AsyncBuffer {
  return {
    byteLength,
    async slice(start, end = byteLength) {
      const before = Date.now();
      const bytes = await store.range(key, start, end - start);
      onRead?.(bytes.byteLength, Date.now() - before);
      return bytes;
    },
  };
}

// フッターの読み込みだけをキャッシュし、データページは問い合わせ終了時に解放する。
export async function openFile(
  store: Store,
  key: string,
  known?: Partial<DataFile>,
  options: Options = {},
): Promise<ParquetFile> {
  const byteLength = known?.bytes ?? (await store.size(key));
  if (!byteLength) throw Error("Missing Parquet: " + key);
  const file = buffer(store, key, byteLength, options);
  const metadata = await parquetMetadataAsync(
    {
      byteLength,
      async slice(start, end = byteLength) {
        const id = [key, start, end].join("#");
        const hit = await options.cache?.get(id);
        if (hit) return hit;
        const body = await file.slice(start, end);
        await options.cache?.put(id, body);
        return body;
      },
    },
    { initialFetchSize: 64 * 1024 },
  );
  if (known?.rows !== undefined && BigInt(known.rows) !== metadata.num_rows)
    throw Error("Unexpected Parquet row count");
  const names = new Map<string, string>();
  for (const column of known?.columns ?? []) {
    const physical = metadata.schema.find((field) => field.field_id === column.id);
    if (physical) names.set(column.name, physical.name);
  }
  let deleted = known?.deleted;
  if (known?.deletes) {
    const d = known.deletes;
    const rows = await parquetReadObjects({
      file: buffer(store, d.key, d.bytes, options),
      columns: ["pos"],
      compressors: codecs,
    });
    deleted = new Set(rows.map((row) => BigInt(row.pos)));
    if (deleted.size !== d.rows || rows.length !== d.rows) throw Error("Unexpected delete count");
  }
  if (deleted)
    for (const pos of deleted)
      if (pos < 0n || pos >= metadata.num_rows) throw Error("Invalid row position");
  return { file, metadata, names, deleted };
}

export async function readRows<T>(
  { file, metadata, names, deleted }: ParquetFile,
  { columns, key, values }: { columns?: string[]; key?: string; values?: readonly Value[] } = {},
): Promise<T[]> {
  const physical = (name: string) => names.get(name) ?? name;
  const selected = columns?.map(physical);
  const field = key && physical(key);
  const bigint = metadata.schema.some((c) => c.name === field && c.type === "INT64");
  const rows = await parquetReadObjects({
    file,
    metadata,
    columns: selected,
    compressors: codecs,
    filter:
      field && values
        ? { [field]: { $in: values.map((x) => (bigint ? BigInt(x) : x)) } }
        : undefined,
    includeRowIndex: !!deleted,
  });
  const visible = deleted
    ? rows.filter((row) => {
        const pos = row[rowIndex];
        if (pos === undefined) throw Error("Missing physical row index");
        return !deleted.has(BigInt(pos));
      })
    : rows;
  const rename = [...names].filter(([name, col]) => name !== col);
  if (rename.length === 0) return visible as T[];
  const logical = new Map(rename.map(([name, col]) => [col, name]));
  return visible.map((row) =>
    Object.fromEntries(Object.entries(row).map(([col, value]) => [logical.get(col) ?? col, value])),
  ) as T[];
}

/**
 * フッターをメモリに持つ。合計が limit バイトを超えたら、いちばん長く使っていないものから捨てる。
 * フッターの合計は表の行数 ÷ 行グループの大きさに比例して増えるので、上限が無いとデータが増えるほど
 * isolate のメモリ (128 MB) を圧迫する。捨てたフッターは次に使うときに読み直す (1 ファイルにつき読み 1 回)
 */
export const boundedFooterCache = (limit: number): FooterCache => {
  const kept = new Map<string, ArrayBuffer>();
  let total = 0;
  const evict = () => {
    for (const [key, footer] of kept) {
      if (total <= limit) return;
      kept.delete(key);
      total -= footer.byteLength;
    }
  };
  return {
    get: async (key) => {
      const footer = kept.get(key);
      if (footer === undefined) return undefined;
      // Map は入れた順に回るので、使ったものを後ろに付け直すと先頭が最も長く使っていないものになる
      kept.delete(key);
      kept.set(key, footer);
      return footer;
    },
    put: async (key, footer) => {
      const old = kept.get(key);
      if (old !== undefined) total -= old.byteLength;
      kept.delete(key);
      kept.set(key, footer);
      total += footer.byteLength;
      evict();
    },
  };
};

type Value = string | number;

/** 列の値を比較できる形にする。BIGINT の列 (area_id) は hyparquet が bigint で返すので数にする */
export const valueOf = (v: unknown): Value | null =>
  typeof v === "string" || typeof v === "number" ? v : typeof v === "bigint" ? Number(v) : null;

/**
 * 並べた列 key が values のどれかである行を読む。値が同じ行グループに入っていても、その行グループは 1 回だけ読む。
 * onRows には、最小・最大で選んだ行グループの行数を渡す
 */
export const readWhere = async <T>(
  file: ParquetFile,
  key: string,
  values: readonly Value[],
  columns: string[],
  onRows?: (rows: number) => void,
): Promise<T[]> => {
  if (values.length === 0) return [];
  // 行グループの候補数は計測用。実際の絞り込みは Hyparquet の $in に任せる。
  if (onRows) {
    const name = file.names.get(key) ?? key;
    let rows = 0;
    for (const group of file.metadata.row_groups) {
      const stats = group.columns.find((c) => c.meta_data?.path_in_schema[0] === name)?.meta_data
        ?.statistics;
      const min = valueOf(stats?.min_value ?? stats?.min),
        max = valueOf(stats?.max_value ?? stats?.max);
      if (min === null || max === null || values.some((v) => min <= v && v <= max))
        rows += Number(group.num_rows);
    }
    onRows(rows);
  }
  return readRows<T>(file, { columns: [...new Set([...columns, key])], key, values });
};
