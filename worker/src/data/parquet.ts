// 直下のデータセットの Parquet を、R2 (data.queria.io) から Range で読む。表は都道府県・
// 市区町村ごとのファイルに分かれ、ファイルの中は lg_code などの列の順に並べてある。フッターの行グループごとの
// その列の最小・最大で、値が入る行グループだけを読む。DuckDB もカタログも使わない
import {
  type FooterCache,
  type OnRead,
  openParquet,
  type ParquetFile,
  readWhere as readWhereFdl,
  rowRangesFor,
  type Store,
} from "@queria-io/fdl";

/**
 * ファイルを開く (フッターを読む)。大きさが分からなければ store に問い合わせる。フッターの長さ (footer) も
 * 分かれば、フッターを 1 回の読みで取れる
 */
export const openFile = async (
  store: Store,
  key: string,
  size?: { bytes: number; footer?: number },
  options: { onRead?: OnRead; cache?: FooterCache } = {},
): Promise<ParquetFile> => {
  const bytes = size?.bytes ?? (await store.size(key));
  if (bytes === null) throw new Error(`not found: ${key}`);
  // openParquet は行数を使わない (目録のファイルは行数が分からない)
  const file = {
    key,
    rows: 0,
    bytes,
    ...(size?.footer !== undefined ? { footerBytes: size.footer } : {}),
  };
  return openParquet(store, file, options);
};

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
  const condition = { in: values };
  onRows?.(
    rowRangesFor(file.metadata, key, condition).reduce((n, r) => n + r.rowEnd - r.rowStart, 0),
  );
  return readWhereFdl<T>(file, key, condition, columns);
};
