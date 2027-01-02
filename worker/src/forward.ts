// 住所 → 町字の正引き。geocoder の表の Parquet を読み、名前の木 (read.ts) と照合の索引 (locate/) で引く。
// 表は Worker の静的アセットにあればそこから丸ごと、無ければ R2 から Range で読む。
// 町字と照合の区域は都道府県ごと、住居表示・地番・番号は市区町村ごと、町名の索引は頭の文字ごとのファイルに
// 分かれていて、要るファイルだけを開く。開いたファイル (フッター)、読んだ行、静的アセットから取ったファイルの
// 中身は問い合わせが終われば手放す (isolate には残さない)
import { waitUntil } from "cloudflare:workers";
import { r2Store, type Store } from "./data/objects";
import { englishAddress, type Roma } from "./english";

import {
  type FooterCache,
  type ParquetFile,
  readRows,
  boundedFooterCache,
  openFile,
  readWhere,
  valueOf,
} from "./data/parquet";
import { dataColumn, dataColumns, dataSystem, toInternal } from "./data/columns";
import {
  CITY_COLUMNS,
  PREF_COLUMNS,
  TOWN_COLUMNS,
  toBasic,
  toCity,
  toPref,
  type CityTableRow,
  type PrefTableRow,
  type TownRow,
} from "./repository/town";
import { PARCEL_COLUMNS, type ParcelRow } from "./repository/parcel";
import {
  cachedStore,
  filesFor,
  nameBucket,
  type Partition,
  resolveTables,
  type Resolved,
  type TableName,
} from "./data/source";
import { INDEX_PREFIX } from "./data/index-prefix";
import { type Indexed, indexManifest, isIndexed, openIndex } from "./data/indexed";
import { machiazaKey, RSDTDSP_COLUMNS, type RsdtdspRow } from "./repository/rsdtdsp";
import type { BasicResult, CityResult } from "./repository/types";
import type { CityRow, PrefRow } from "./repository/types";
import { nearestAddress, type Nearby } from "./nearby";
import {
  parcelAt,
  REVERSE_PARCEL_COLUMNS,
  type ReverseParcel,
  type ReverseParcelRow,
} from "./reverse_parcel";
import { FORMER_CITY_COLUMNS, type FormerCityRow } from "./names";
import { TOWN_NAME_COLUMNS, type TownNameRow } from "./names";
import {
  cityIndex,
  MATCH_AREA_COLUMNS,
  MATCH_NUMBER_COLUMNS,
  MATCH_RESIDENCE_EXACT_COLUMNS,
  type MatchAreaRow,
  type MatchExactResidenceRow,
  type MatchNumberRow,
} from "./locate/index";
import { atPref, type LocateDeps, locateIn, resultOf } from "./locate/result";
import { citiesUndecided, read, treeOf, type Tree } from "./read";
import { norm } from "./locate/norm";
import { emptyIDs, emptyMachiaza, emptySA, formatAddress, type MatchedResult } from "./address";
import type { CodeDeps, LinkRow, SmallAreaRow } from "./codes";
import {
  CITY_HISTORY_COLUMNS,
  type CityHistory,
  cityHistory,
  type CityHistoryRow,
} from "./city_history";
import type { AutocompleteDeps } from "./autocomplete";
import { limiter, type Limiter } from "./limit";

export type ForwardEnv = {
  DATA: R2Bucket;
  /**
   * 表の置き場 (DATA の中のキー)。「…/」なら FDL のデータセットで、最新のバージョンを読む。
   * 「….json」なら表ごとのファイルを並べた目録 (src/data/source.ts)
   */
  DATA_SOURCE: string;
  /** FDL のバージョンを固定するときの番号か commit の ID。空なら最新に従う */
  DATA_PIN?: string;
  /** 応答のあとも裏の処理を続ける (ctx.waitUntil) */
  waitUntil?: (p: Promise<unknown>) => void;
  /**
   * 行を絞って読む表 (src/data/indexed.ts) の索引を置いた R2。データセットのほかの表も、索引を作ったバージョンで読む。
   * 無ければ、すべてデータセットの Parquet から読む
   */
  INDEX?: R2Bucket;
  /**
   * 拠点の Cache API (caches.default)。置けば、data.queria.io から読んだものを拠点に置き、冷えた isolate でも
   * 取りに行かずに済ませる (src/data/source.ts の cachedStore)。テストは置かない
   */
  CACHE?: Pick<Cache, "match" | "put">;
};

/**
 * 1 件の問い合わせで何をどれだけ読んだか。重いところを探すためにログへ出す。
 * 問い合わせごとに作って Files に持たせる (isolate の中で並ぶ問い合わせの数を混ぜない)
 */
export type ForwardStats = {
  reads: number;
  /** 索引 (INDEX) から読んだ分は入らない */
  bytes: number;
  /** 読み込みを待った時間の合計 (読みが並ぶと重なる) */
  r2_ms: number;
  cities: string[];
  /** 展開した行数。索引 (INDEX) から引いた分は、返った行だけを数える */
  rows: number;
  /** 読む先 (refs・バージョン) と isolate で使い回すもの (市区町村・都道府県・旧市区町村の表) を用意した時間 */
  setup_ms: number;
};
const emptyStats = (): ForwardStats => ({
  reads: 0,
  bytes: 0,
  r2_ms: 0,
  cities: [],
  rows: 0,
  setup_ms: 0,
});
const counter = (stats: ForwardStats) => (bytes: number, ms: number) => {
  stats.reads += 1;
  stats.bytes += bytes;
  stats.r2_ms += ms;
};

/**
 * 1 件の問い合わせ (Session) で開いたファイルと、読む先 (store)。静的アセットの store は取ったファイルの中身を
 * 持つので、問い合わせごとに作り、終われば手放す
 */
type Files = {
  store: Store;
  opened: Map<string, Promise<ParquetFile>>;
  /** 行を絞って読む表の索引。無ければ Parquet から読む */
  indexed: Indexed | null;
  stats: ForwardStats;
};

/** 行を絞って読む表 (市区町村と都道府県の表と、逆引きの地番の区画のメッシュのファイルは丸ごと読む) */
type KeyedTable = Exclude<TableName, "city" | "pref" | "city_history" | "reverse_parcel">;

/** 表ごとの、行グループを絞る列と読む列 */
const KEEP: Record<KeyedTable, { sortKey: string; columns: string[] }> = {
  town: { sortKey: "lg_code", columns: TOWN_COLUMNS },
  match_area: { sortKey: "lg_code", columns: MATCH_AREA_COLUMNS },
  match_number: { sortKey: "area_id", columns: MATCH_NUMBER_COLUMNS },
  match_residence_exact: { sortKey: "area_id", columns: MATCH_RESIDENCE_EXACT_COLUMNS },
  rsdtdsp: { sortKey: "machiaza_key", columns: RSDTDSP_COLUMNS },
  parcel: { sortKey: "machiaza_key", columns: PARCEL_COLUMNS },
  town_name: { sortKey: "name_key", columns: TOWN_NAME_COLUMNS },
  former_city: { sortKey: "name_key", columns: FORMER_CITY_COLUMNS },
  code_link: {
    sortKey: "code",
    columns: ["system", "code", "related_system", "related_code", "share"],
  },
  small_area: {
    sortKey: "key_code",
    columns: ["key_code", "city_code", "pref_name", "city_name", "area_name", "lng", "lat"],
  },
};

/** 町字が決まった後に読む表 (市区町村ごとのファイル) */
const AFTER_TOWN: readonly KeyedTable[] = [
  "match_area",
  "match_number",
  "match_residence_exact",
  "rsdtdsp",
  "parcel",
];

/** 市区町村 lgCode の行が入るファイル。市区町村ごとの表と、都道府県ごとの表のどちらでも選べる */
const cityPart = (lgCode: string): Partition => ({
  prefecture_code: lgCode.slice(0, 2),
  local_government_code: lgCode,
});

const prefOf = (lgCode: string) => lgCode.slice(0, 2);

/**
 * 表を読む先。問い合わせごとに files を作る。フッターと大きさは isolate の中で持つ (読み直すと 1 ファイルにつき
 * 読み込みが 1 回増える)。フッターは解釈したメタデータの 1/9 ほどの大きさで、合計は FOOTER_LIMIT までに抑える。
 * 表のファイルが変われば Built ごと作り直して手放す (前のバージョンのフッターを残さない)
 */
type Opener = {
  files: (stats: ForwardStats) => Files;
  known: Resolved["files"];
};

const opener = (
  store: Store,
  known: Resolved["files"],
  indexed: (() => Indexed) | null,
): Opener => ({
  files: (stats) => ({ store, opened: new Map(), indexed: indexed && indexed(), stats }),
  known,
});

/** isolate の中で使い回すもの。表のファイルが変われば作り直す */
type Built = {
  version: string;
  cities: CityRow[];
  prefs: PrefRow[];
  city: (lgCode: string) => CityResult | undefined;
  pref: (lgCode: string) => PrefRow | undefined;
  /** 問い合わせごとの files を作る */
  files: (stats: ForwardStats) => Files;
  /** 表 name の、want の行が入るファイルを開く (問い合わせの中では 1 回だけ開く) */
  open: (name: TableName, want: Partition, files: Files) => Promise<ParquetFile[]>;
  /** 町字を読むときに、町字から先で読む表のファイルも開いておくか。開くのはフッターだけなので読みを並べられる */
  prefetch: boolean;
  /** 地域コードの対応 (code_link・small_area) があるか。無いバージョンでは /v1/codes が答えない */
  hasCodes: boolean;
  /** 名前の木 (市区町村と旧市区町村名)。初めて使うときに 1 回だけ作る (3 万行を読むので、使わない API では作らない) */
  tree: () => Promise<Tree>;
  /** 市区町村コードの履歴 (4,000 行ほど) を丸ごと読む。isolate の中で 1 回だけ読む。表が無いバージョンでは null */
  cityHistory: () => Promise<CityHistory | null>;
};

let cached: { version: string; revision: string | null; built: Built } | null = null;

/**
 * isolate に持つフッターの上限。全部のファイルのフッターは行グループ 30,720 行で約 11 MB、8,192 行で約 28 MB。
 * 1 つの isolate が読むのは一部の市区町村なので、普段は上限に届かない
 */
const FOOTER_LIMIT = 32 * 1024 * 1024;

/** 名前の木が使う旧市区町村名の列。使わない列を読まないぶん、展開が半分の時間で済む */
const TREE_COLUMNS = ["name", "town_prefix", "lg_code"] as const;
type TreeRow = Pick<FormerCityRow, (typeof TREE_COLUMNS)[number]>;

/** withTree は、名前の木に使う旧市区町村名をほかの表と並べて読むか (後で読むと、読みの往復が 1 回増える) */
const build = async (
  opener: Opener,
  { tables, version }: Resolved,
  stats: ForwardStats,
  withTree: boolean,
): Promise<Built> => {
  const cache: FooterCache = boundedFooterCache(FOOTER_LIMIT);
  // 目録のファイルは大きさが分からない。問い合わせごとに大きさを問い合わせないよう、フッターと一緒に持つ
  // 読み終えた値だけを覚える (読んでいる途中の Promise を別のリクエストに渡すと、渡したリクエストが先に終わったときに決着しない)
  const bytes = new Map<string, number>();
  const knownOf = async (store: Store, key: string) => {
    const known = opener.known[key];
    if (known) return known;
    const kept = bytes.get(key);
    if (kept !== undefined) return { bytes: kept };
    const n = await store.size(key);
    if (n === null) throw new Error(`not found: ${key}`);
    bytes.set(key, n);
    return { bytes: n };
  };
  const openOnce = ({ store, opened, stats }: Files, key: string) => {
    const hit = opened.get(key);
    if (hit) return hit;
    const onRead = counter(stats);
    const p = knownOf(store, key).then((known) => openFile(store, key, known, { onRead, cache }));
    opened.set(key, p);
    // 開けなかったファイルは覚えずに、使うときに開き直す (先に開いておくのに失敗しても、問い合わせを落とさない)
    p.catch(() => opened.delete(key));
    return p;
  };
  const open = (name: TableName, want: Partition, files: Files) =>
    Promise.all(filesFor(tables[name] ?? [], want).map((k) => openOnce(files, k)));
  const whole = <T>(name: TableName, columns: readonly string[], files: Files) =>
    open(name, {}, files)
      .then((files) => Promise.all(files.map((t) => readTable<T>(t, columns))))
      .then((rows) => rows.flat());
  const formers = (files: Files) => whole<TreeRow>("former_city", TREE_COLUMNS, files);
  // 市区町村・都道府県・旧市区町村名の表は並べて読む (冷えた isolate で、読みの往復を順に待たない)
  const first = opener.files(stats);
  const [cityRows, prefRows, formerRows] = await Promise.all([
    whole<CityTableRow>("city", CITY_COLUMNS, first),
    whole<PrefTableRow>("pref", PREF_COLUMNS, first),
    withTree ? formers(first) : null,
  ]);
  const cities = cityRows.map(toCity);
  const prefs = prefRows.map(toPref);
  const cityByCode = new Map(cities.map((c) => [c.lgCode, c]));
  const prefByCode = new Map(prefs.map((p) => [p.lgCode, p]));
  return {
    version,
    cities,
    prefs,
    city: (lgCode) => cityByCode.get(lgCode),
    pref: (lgCode) => prefByCode.get(lgCode),
    files: opener.files,
    open,
    prefetch: true,
    hasCodes: tables.code_link.length > 0 && tables.small_area.length > 0,
    tree: onceOnly(async () =>
      treeOf(cities, formerRows ?? (await formers(opener.files(emptyStats())))),
    ),
    cityHistory: onceOnly(async () => {
      if (tables.city_history.length === 0) return null;
      const files = await open("city_history", {}, opener.files(emptyStats()));
      const rows = await Promise.all(
        files.map((t) => readTable<CityHistoryRow>(t, CITY_HISTORY_COLUMNS)),
      );
      return cityHistory(rows.flat());
    }),
  };
};

/** 表を丸ごと読み、行を照合のコードが使う列の名前と値にする (data/columns.ts) */
const readTable = async <T>(file: ParquetFile, columns: readonly string[]): Promise<T[]> =>
  (await readRows<Record<string, unknown>>(file, { columns: dataColumns(columns) })).map((r) =>
    toInternal<T>(columns, r),
  );

/**
 * 引数なしで一度だけ読む口。isolate の中で使い回すので、読み終えた値だけを覚える (読んでいる途中の Promise を別のリクエストに渡すと、渡したリクエストが先に終わったときに決着しない)。
 * 失敗したら次に呼ばれたときに読み直す
 */
const onceOnly = <V>(load: () => Promise<V>): (() => Promise<V>) => {
  let kept: { value: V } | null = null;
  return async () => {
    const { value } = kept ?? { value: await load() };
    kept ??= { value };
    return value;
  };
};

/** 一度だけ読む口。同じ鍵で何度呼んでも、問い合わせの中では 1 回だけ読む */
const once = <K, V>(load: (k: K) => Promise<V>): ((k: K) => Promise<V>) => {
  const kept = new Map<K, Promise<V>>();
  return (k) => {
    const hit = kept.get(k);
    if (hit) return hit;
    const p = load(k);
    kept.set(k, p);
    return p;
  };
};

/** 表 name の、並べた列が values のどれかである行を読む。want の行が入るファイルだけを読む */
const readBy =
  <T extends Record<string, unknown>, V extends string | number>(
    built: Built,
    name: KeyedTable,
    files: Files,
  ) =>
  async (want: Partition, values: readonly V[]): Promise<T[]> => {
    const { sortKey, columns } = KEEP[name];
    const { indexed, stats } = files;
    if (indexed && isIndexed(name)) {
      const t0 = Date.now();
      const rows = await indexed.rows(name, values);
      stats.reads += 1;
      stats.r2_ms += Date.now() - t0;
      stats.rows += rows.length;
      return rows.map((r) => toInternal<T>([...columns, sortKey], r));
    }
    const opened = await built.open(name, want, files);
    const parts = await Promise.all(
      opened.map(async (t) => {
        const rows = await readWhere<Record<string, unknown>>(
          t,
          dataColumn(sortKey),
          values,
          dataColumns(columns),
          (n) => (files.stats.rows += n),
        );
        return rows.map((r) => toInternal<T>([...columns, sortKey], r));
      }),
    );
    return parts.flat();
  };

/**
 * readBy で読んだ行を覚える口。同じ値は問い合わせの中で 1 回だけ読み、まとめて渡された値は行グループを 1 回だけ読む
 */
const rowsOf = <T extends Record<string, unknown>, V extends string | number>(
  built: Built,
  name: KeyedTable,
  files: Files,
) => {
  const load = readBy<T, V>(built, name, files);
  const { sortKey } = KEEP[name];
  const kept = new Map<V, Promise<T[]>>();
  return async (want: Partition, values: readonly V[]): Promise<T[]> => {
    const unique = [...new Set(values)];
    const missing = unique.filter((v) => !kept.has(v));
    if (missing.length > 0) {
      // 読んだ行は値ごとに 1 回で分ける (値ごとに全部の行を見直さない)
      const read = load(want, missing).then((rows) =>
        Map.groupBy(rows, (r) => valueOf(r[sortKey])),
      );
      for (const v of missing)
        kept.set(
          v,
          read.then((byValue) => byValue.get(v) ?? []),
        );
    }
    return (await Promise.all(unique.map((v) => kept.get(v) ?? []))).flat();
  };
};

/** 1 件の問い合わせの間に使う、町字・番号を読む口と当て方 */
type Session = {
  /** 読んだ市区町村の数。持っている行とファイルのメタデータの量の目安 */
  cities: () => number;
  town: (lgCode: string, machiazaId: string) => Promise<BasicResult | null>;
  towns: (lgCode: string) => Promise<BasicResult[]>;
  townsOf: (lgCodes: readonly string[]) => Promise<BasicResult[]>;
  parcels: (lgCode: string, machiazaId: string) => Promise<ParcelRow[]>;
  rows: (lgCode: string, machiazaId: string) => Promise<RsdtdspRow[]>;
  names: (key: string) => Promise<TownNameRow[]>;
  formers: (key: string) => Promise<FormerCityRow[]>;
  locate: LocateDeps;
};

const session = (built: Built, stats: ForwardStats): Session => {
  const files = built.files(stats);
  // 町字と照合の区域は、変換した後の形だけを持つ (読んだ行も持つと、同じ内容でメモリを 2 倍使う)
  const townRows = readBy<TownRow, string>(built, "town", files);
  const visited = new Set<string>();
  /**
   * 市区町村を初めて読むときに呼ぶ。町字から先で読む表のファイルも、この市区町村のものを今のうちに開いておく
   * (読みを並べる)。開けなくても、使うときに開き直す
   */
  const visit = (lgCode: string) => {
    if (visited.has(lgCode)) return;
    visited.add(lgCode);
    stats.cities.push(lgCode);
    if (!built.prefetch) return;
    for (const name of AFTER_TOWN)
      (files.indexed && isIndexed(name)
        ? files.indexed.prepare(name, lgCode)
        : built.open(name, cityPart(lgCode), files)
      ).catch(() => []);
  };
  /** 市区町村ごとの町字。まだ読んでいない市区町村は、都道府県ごとに 1 回の読みでまとめて読む */
  const kept = new Map<string, Promise<BasicResult[]>>();
  const townsOf = async (lgCodes: readonly string[]): Promise<BasicResult[]> => {
    const missing = [...new Set(lgCodes)].filter((c) => !kept.has(c));
    missing.forEach(visit);
    for (const [prefCode, codes] of Map.groupBy(missing, prefOf)) {
      const read = townRows({ prefecture_code: prefCode }, codes);
      for (const c of codes)
        kept.set(
          c,
          read.then((rows) => rows.filter((r) => r.lg_code === c).map(toBasic)),
        );
    }
    return (await Promise.all(lgCodes.map((c) => kept.get(c) ?? []))).flat();
  };
  const towns = (lgCode: string) => townsOf([lgCode]);
  const townByCode = once(async (code: string): Promise<BasicResult | null> => {
    const row = await files.indexed?.town(code);
    stats.reads += 1;
    stats.rows += row ? 1 : 0;
    return row ? toBasic(toInternal<TownRow>(TOWN_COLUMNS, row)) : null;
  });
  // 索引があれば、その町字の行だけを読む
  const town = async (lgCode: string, machiazaId: string) =>
    files.indexed
      ? townByCode(machiazaKey(lgCode, machiazaId))
      : ((await towns(lgCode)).find((b) => b.machiazaId === machiazaId) ?? null);
  const byMachiaza =
    <T extends Record<string, unknown>>(
      read: (want: Partition, values: readonly string[]) => Promise<T[]>,
    ) =>
    (lgCode: string, machiazaIds: readonly string[]) =>
      read(
        cityPart(lgCode),
        machiazaIds.map((m) => machiazaKey(lgCode, m)),
      );
  // 照合に使う番号の行は、まとめた後の形 (areaNumbers) だけを持つ
  const numbers = readBy<MatchNumberRow, number>(built, "match_number", files);
  const residences = readBy<MatchExactResidenceRow, number>(built, "match_residence_exact", files);
  const areaRows = readBy<MatchAreaRow, string>(built, "match_area", files);
  const areas = once(async (lgCode: string) => {
    visit(lgCode);
    return cityIndex(await areaRows(cityPart(lgCode), [lgCode]));
  });
  const byName = <T extends Record<string, unknown>>(name: KeyedTable) => {
    const read = rowsOf<T, string>(built, name, files);
    return (key: string) => read({ name_bucket: nameBucket(key) }, [key]);
  };
  const one =
    <T>(read: (lgCode: string, ids: readonly string[]) => Promise<T[]>) =>
    (lgCode: string, machiazaId: string) =>
      read(lgCode, [machiazaId]);
  return {
    cities: () => visited.size,
    town,
    towns,
    townsOf,
    parcels: one(byMachiaza(rowsOf<ParcelRow, string>(built, "parcel", files))),
    rows: one(byMachiaza(rowsOf<RsdtdspRow, string>(built, "rsdtdsp", files))),
    names: byName<TownNameRow>("town_name"),
    formers: byName<FormerCityRow>("former_city"),
    locate: {
      index: areas,
      numbers: (lgCode, ids) => numbers(cityPart(lgCode), ids),
      exactResidences: (lgCode, ids) => residences(cityPart(lgCode), ids),
      rsdt: byMachiaza(readBy<RsdtdspRow, string>(built, "rsdtdsp", files)),
      parcels: byMachiaza(readBy<ParcelRow, string>(built, "parcel", files)),
      town,
      city: built.city,
      memo: new Map(),
      areaNumbers: new Map(),
    },
  };
};

/** 今読む表のバージョン。答えに付け、キャッシュの鍵にも使う */
export const dataVersion = async (env: ForwardEnv): Promise<string> =>
  (await sourceOf(env)).resolved.version;

/** 表を読む先。読んだ範囲は拠点の Cache API に置く (env.CACHE があるとき) */
type Source = { resolved: Resolved; opener: Opener; revision: string | null };

/** 索引を読む口。データセットの表と同じく、読んだ範囲を拠点の Cache API に置く */
const indexStore = (bucket: R2Bucket, cache: ForwardEnv["CACHE"]) => {
  const store = r2Store(bucket, INDEX_PREFIX);
  return cache ? cachedStore(store, cache, "https://fdl.invalid/index/", waitUntil) : store;
};

const sourceOf = async (env: ForwardEnv): Promise<Source> => {
  const { INDEX } = env;
  const manifest = INDEX ? await indexManifest(INDEX) : null;
  // 固定したバージョンの索引でなければ、Parquet から読む
  const index =
    INDEX && manifest && (!env.DATA_PIN || env.DATA_PIN === manifest.sourceVersion)
      ? { bucket: INDEX, manifest }
      : null;
  const resolved = await resolveTables(
    env.DATA,
    env.DATA_SOURCE,
    index?.manifest.sourceVersion ?? env.DATA_PIN,
    env.waitUntil,
    env.CACHE,
  );
  const store = r2Store(env.DATA);
  return {
    resolved,
    opener: opener(
      env.CACHE ? cachedStore(store, env.CACHE, undefined, waitUntil) : store,
      resolved.files,
      index && openIndex(index.bucket, index.manifest, indexStore(index.bucket, env.CACHE)),
    ),
    revision: index?.manifest.revision ?? null,
  };
};

const builtFor = async (env: ForwardEnv, stats: ForwardStats, withTree = false): Promise<Built> => {
  const t0 = Date.now();
  const { resolved, opener, revision } = await sourceOf(env);
  // 読み終えた値だけを覚える (読んでいる途中の Promise を別のリクエストに渡すと、渡したリクエストが先に終わったときに決着しない)
  const kept = () =>
    cached?.version === resolved.version && cached.revision === revision ? cached.built : null;
  const read = kept() ?? (await build(opener, resolved, stats, withTree));
  // 冷えた isolate に同時に来た問い合わせはそれぞれ読む。先に読み終えたものを使い、名前の木を何度も作らない
  const built = kept() ?? read;
  cached = { version: resolved.version, revision, built };
  stats.setup_ms = Date.now() - t0;
  return built;
};

/**
 * 結果を絞る地域に入るか。area は都道府県コード (2 桁) か市区町村コード (5 桁)。
 * 政令市のコードは区のコードの頭にならない (横浜市 14100、中区 14104) ので、政令市なら区も含める
 */
export const areaFilter = (
  cities: readonly CityResult[],
  area: string | undefined,
): ((code: string | null) => boolean) => {
  if (area === undefined) return () => true;
  if (area.length === 2) return (code) => (code ?? "").startsWith(area);
  const parents = cities.filter((c) => c.lgCode.startsWith(area) && !c.ward);
  const codes = new Set(
    cities
      .filter(
        (c) =>
          c.lgCode.startsWith(area) ||
          parents.some(
            (p) => p.pref === c.pref && (p.county ?? "") === (c.county ?? "") && p.city === c.city,
          ),
      )
      .map((c) => c.lgCode.slice(0, 5)),
  );
  return (code) => codes.has((code ?? "").slice(0, 5));
};

/**
 * 照合の読み口。一括変換の住所はこれを 1 つ共有し、同じ市区町村の町字・番号の行を一括の中で 1 回だけ読む。
 * 読んだ行は一括が終われば手放す (isolate には残さない)
 */
export type Batch = {
  built: Built;
  /** 次の住所が使う Session。読んだ市区町村が SESSION_CITIES 以上になったら新しくする */
  session: () => Session;
  /** 市区町村が 1 つに決まらない住所を 1 件ずつ処理する口 */
  oneByOne: Limiter;
  stats: ForwardStats;
  cold: boolean;
};

/**
 * 1 つの Session で読む市区町村の数の目安。市区町村名の無い住所は 1 件で最大 10 の市区町村を読むので、一括の間
 * 持ち続けると isolate のメモリ (128 MB) を超える。前の Session は、使っている住所の照合が終われば手放される。
 * 読み直すのは、前の Session で読んだ市区町村の住所が離れて並ぶときだけ
 */
const SESSION_CITIES = 20;

export const openBatch = async (env: ForwardEnv): Promise<Batch> => {
  const stats = emptyStats();
  const cold = cached === null;
  const built = await builtFor(env, stats, true);
  let current = session(built, stats);
  return {
    built,
    session: () => {
      if (current.cities() >= SESSION_CITIES) current = session(built, stats);
      return current;
    },
    oneByOne: limiter(1),
    stats,
    cold,
  };
};

/** 1 つのリクエストで読んだ量と時間をログに出す。一括では住所を並べて照合するので、住所ごとには分けない */
export const logForward = ({ stats, cold }: Batch, addresses: number, wall_ms: number) =>
  console.log(JSON.stringify({ geocode: true, addresses, cold, wall_ms, ...stats }));

/**
 * 住所ごとの処理の種類。どの深さまで引く住所が多いかを数えるために書く。
 * 入力した住所と、返した結果の場所 (市区町村を含む) は書かない
 */
const logKind = (results: readonly MatchedResult[]) =>
  console.log(
    JSON.stringify({
      geocode_kind: true,
      match_level: results[0]?.match_level ?? null,
    }),
  );

export const geocode = async (
  /** 一括で共有する読み口。空や長すぎる住所では開かない */
  open: () => Promise<Batch>,
  address: string,
  limit: number,
  /** 都道府県コード (2 桁) か市区町村コード (5 桁)。渡されたら、その中の結果だけを返す */
  area?: string,
): Promise<{
  results: MatchedResult[];
  postalCode: (r: MatchedResult) => Promise<string | null>;
  english: (r: MatchedResult) => Promise<string | null>;
}> => {
  // 空の住所と長すぎる住所は照合しない (一括の住所は API で長さを検証しない。照合の計算量は住所の長さの 3 乗で増える)
  checkAddress(address);
  const batch = await open();
  const { built } = batch;
  const inArea = areaFilter(built.cities, area);
  const a = norm(address);
  // 住所のいちばん前に書かれた都道府県名。住所全体と一致したら、市区町村以下は推定しない
  const pref = built.prefs
    .map((p) => {
      const name = norm(p.prefName);
      const at = a.indexOf(name);
      return { p, at, exact: a === name, rest: a.slice(at + name.length) };
    })
    .filter((x) => x.at >= 0)
    .sort((x, y) => x.at - y.at)[0];
  const tree = await built.tree();
  const match = async () => {
    const s = batch.session();
    const found = await read(
      {
        tree,
        allow: inArea,
        names: s.names,
        locate: (code, rest) => locateIn(code, rest, s.locate),
        result: (r, f, code, rest) => resultOf(r, f, code, rest, s.locate),
      },
      address,
    );
    return { town: s.town, found: found.filter((x) => inArea(x.ids.lg_code)) };
  };
  // 市区町村が決まらない住所は 1 件で最大 10 の市区町村を読むので、並べない (市区町村コードで絞ったときは 1 つだけ読む)
  const many = area?.length !== 5 && citiesUndecided(tree, address);
  const { town, found } = pref?.exact
    ? { town: batch.session().town, found: [] }
    : await (many ? batch.oneByOne(match) : match());
  // 市区町村まで読めなければ、住所に書かれた都道府県の代表点を返す
  const results =
    found.length > 0
      ? found.slice(0, limit)
      : pref && inArea(pref.p.lgCode)
        ? [atPref(prefOnly(pref.p.lgCode, pref.p.prefName, pref.rest), pref.p)]
        : [];
  logKind(results);
  const postalCode = async (r: MatchedResult) =>
    r.ids.lg_code && r.ids.machiaza_id
      ? ((await town(r.ids.lg_code, r.ids.machiaza_id))?.postCode ?? null)
      : null;
  // Romaji of the most detailed part matched: the town row, else the city or prefecture row
  const romaOf = async (r: MatchedResult): Promise<Roma> => {
    const lg = r.ids.lg_code;
    if (lg === null) return {};
    const row = r.ids.machiaza_id ? await town(lg, r.ids.machiaza_id) : null;
    return row?.roma ?? built.city(lg)?.roma ?? built.pref(lg)?.roma ?? {};
  };
  const english = async (r: MatchedResult) => englishAddress(r.structured_address, await romaOf(r));
  return { results, postalCode, english };
};

/** rest は住所の都道府県名より後ろ (照合できなかった部分) */
const prefOnly = (lgCode: string, prefName: string, rest: string): MatchedResult => {
  const sa = { ...emptySA(), pref: prefName };
  const unmatched = rest.replace(/^-+|-+$/g, "");
  return {
    matched_address: formatAddress(sa),
    unmatched_address: unmatched === "" ? null : [unmatched],
    match_level: "pref",
    score: 0,
    ids: { ...emptyIDs(), lg_code: lgCode },
    structured_address: sa,
    coordinates: null,
    machiaza: emptyMachiaza(),
  };
};

/** 座標の近くの住所。lgCode は境界タイルで決めた市区町村 (6 桁) */
export const nearby = async (
  env: ForwardEnv,
  lgCode: string,
  lat: number,
  lng: number,
): Promise<Nearby | null> => {
  const stats = emptyStats();
  const s = session(await builtFor(env, stats), stats);
  return nearestAddress(await s.towns(lgCode), s.rows, lat, lng);
};

/**
 * 座標の地番。lgCode は境界タイルで決めた市区町村 (6 桁)、mesh1km は点の 1km メッシュ。
 * その市区町村・メッシュの地番図の区画だけを読む。表の無いバージョンでは null
 */
export const parcelNear = async (
  env: ForwardEnv,
  lgCode: string,
  mesh1km: string,
  lat: number,
  lng: number,
): Promise<ReverseParcel | null> => {
  const stats = emptyStats();
  const built = await builtFor(env, stats);
  const files = await built.open(
    "reverse_parcel",
    { local_government_code: lgCode, mesh_1km_code: mesh1km },
    built.files(stats),
  );
  const rows = await Promise.all(
    files.map((f) => readRows<ReverseParcelRow>(f, { columns: [...REVERSE_PARCEL_COLUMNS] })),
  );
  return parcelAt(rows.flat(), lng, lat);
};

/** 同じ公開バージョンから一覧と出典のバージョンを取得する。 */
export const municipalities = async (env: ForwardEnv) => {
  const { cities, version } = await builtFor(env, emptyStats());
  return { cities, version };
};

/** /v1/autocomplete が読む口 (src/autocomplete.ts)。市区町村と都道府県は持っている表、町字と番号は市区町村のファイルから引く */
export const autocompleteDeps = async (env: ForwardEnv): Promise<AutocompleteDeps> => {
  const stats = emptyStats();
  const built = await builtFor(env, stats);
  // 入力補助は町字の表と住居表示・地番の表しか読まないので、照合の索引のファイルを先に開かない
  const s = session({ ...built, prefetch: false }, stats);
  return {
    prefs: built.prefs,
    cities: built.cities,
    towns: s.towns,
    blocks: s.rows,
    parcels: s.parcels,
    townNames: s.names,
  };
};

/** コードの対応表が無いバージョン (表を足す前) を読んでいる */
export const MAX_ADDRESS_LENGTH = 100;

export class ErrEmptyAddress extends Error {
  constructor() {
    super("address cannot be empty");
  }
}

export class ErrAddressTooLong extends Error {
  constructor() {
    super(`address too long: max ${MAX_ADDRESS_LENGTH} characters`);
  }
}

/** Rejects an address that is empty or longer than MAX_ADDRESS_LENGTH characters, spaces collapsed */
const checkAddress = (address: string): void => {
  const s = address.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (s === "") throw new ErrEmptyAddress();
  if (Array.from(s).length > MAX_ADDRESS_LENGTH) throw new ErrAddressTooLong();
};

export class ErrNoCodeTables extends Error {}

/** /v1/codes が読む口 (src/codes.ts)。対応は体系とコードの頭 2 桁、小地域は都道府県ごとのファイルから引く */
export const codeDeps = async (env: ForwardEnv): Promise<CodeDeps> => {
  const stats = emptyStats();
  const built = await builtFor(env, stats);
  if (!built.hasCodes) throw new ErrNoCodeTables("code_link and small_area are missing");
  const s = session(built, stats);
  const files = built.files(stats);
  const links = rowsOf<LinkRow, string>(built, "code_link", files);
  const areas = rowsOf<SmallAreaRow, string>(built, "small_area", files);
  return {
    links: (system, code) =>
      links({ system: dataSystem(system), code_prefix: code.slice(0, 2) }, [code]),
    towns: s.townsOf,
    smallAreas: async (keyCodes) =>
      (
        await Promise.all(
          [...Map.groupBy(keyCodes, prefOf)].map(([prefecture_code, codes]) =>
            areas({ prefecture_code }, codes),
          ),
        )
      ).flat(),
    city: built.city,
    history: built.cityHistory,
  };
};

/** /v1/codes/city/current が読む口。履歴の表が無いバージョンでは ErrNoCodeTables */
export const cityHistoryOf = async (env: ForwardEnv): Promise<CityHistory> => {
  const h = await (await builtFor(env, emptyStats())).cityHistory();
  if (h === null) throw new ErrNoCodeTables("city_history is missing");
  return h;
};
