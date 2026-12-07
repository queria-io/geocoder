// 住所 → 町字の正引き。geocoder の表の Parquet を読み、abr-geocoder から写した当て方 (matching/) に渡す。
// 表は Worker の静的アセットにあればそこから丸ごと、無ければ R2 から Range で読む。
// 町字と照合の区域は都道府県ごと、住居表示・地番・番号は市区町村ごと、町名の索引は頭の文字ごとのファイルに
// 分かれていて、要るファイルだけを開く。開いたファイル (フッター)、読んだ行、静的アセットから取ったファイルの
// 中身は問い合わせが終われば手放す (isolate には残さない)
import { preNormalize } from "./matching/pre_normalize";
import {
  type FooterCache,
  memoryFooterCache,
  type ParquetFile,
  r2Store,
  readRows,
  type Store,
} from "@queria-io/fdl-js";

import { assetsStore, openFile, readWhere, valueOf } from "./data/parquet";
import { Match } from "./matching/match_core";
import { NewMatcher, type Impl } from "./matching/matcher";
import { Detail, type MatchedResult } from "./model/model";
import { lazyRepository } from "./repository/lazy";
import {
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
  filesFor,
  nameBucket,
  type Partition,
  resolveAssets,
  resolveTables,
  type Resolved,
  type TableName,
} from "./data/source";
import { machiazaKey, RSDTDSP_COLUMNS, type RsdtdspRow } from "./repository/rsdtdsp";
import type { BasicResult, CityResult } from "./repository/types";
import type { CityRow, PrefRow } from "./repository/memory";
import { nearestAddress, type Nearby } from "./nearby";
import { withNumberTail } from "./number_tail";
import { withAzaSkipped } from "./skip_aza";
import { withOazaChome } from "./oaza_chome";
import { withRenamedWard } from "./renamed_ward";
import {
  FORMER_CITY_COLUMNS,
  type FormerCityRow,
  formerOrTown,
  withFormerCity,
} from "./former_city";
import {
  MAX_LIMIT,
  orderCandidates,
  TOWN_NAME_COLUMNS,
  type TownNameRow,
  withoutCity,
} from "./no_city";
import {
  cityIndex,
  MATCH_AREA_COLUMNS,
  MATCH_NUMBER_COLUMNS,
  type MatchAreaRow,
  type MatchNumberRow,
} from "./locate/index";
import { atPref, type LocateDeps, locateIn, resultOf, withLocated } from "./locate/result";
import { read, treeOf, type Tree } from "./read";
import { norm } from "./locate/norm";
import { emptyIDs, emptyMachiaza, emptySA, FormatAddress } from "./model/model";
import { stepIf } from "./evidence";
import type { CodeDeps, LinkRow, SmallAreaRow } from "./codes";
import {
  CITY_HISTORY_COLUMNS,
  type CityHistory,
  cityHistory,
  type CityHistoryRow,
} from "./city_history";
import type { AutocompleteDeps } from "./autocomplete";

export type ForwardEnv = {
  /**
   * Worker の静的アセット。pnpm build:data で表を置いていて、そのバージョンが R2 で今読むバージョンと
   * 同じなら、R2 ではなくここから読む
   */
  ASSETS?: Fetcher;
  DATA: R2Bucket;
  /**
   * 表の置き場 (DATA の中のキー)。「…/」なら FDL のリポジトリで、refs/heads/main が指すバージョンを読む。
   * 「….json」なら表ごとのファイルを並べた目録 (src/data/source.ts)
   */
  DATA_SOURCE: string;
  /** FDL のバージョンを固定するときの ID。空なら refs/heads/main に従う */
  DATA_PIN?: string;
  /** "upstream" なら abr-geocoder の移植で読む (比較用)。既定は名前の木 (src/read.ts) */
  READER?: string;
  /** 応答のあとも裏の処理を続ける (ctx.waitUntil) */
  waitUntil?: (p: Promise<unknown>) => void;
};

/** 1 件の問い合わせで何をどれだけ読んだか。重いところを探すためにログへ出す */
export type ForwardStats = {
  reads: number;
  bytes: number;
  /** 読み込みを待った時間の合計 (読みが並ぶと重なる) */
  r2_ms: number;
  cities: string[];
  rows: number;
};
const emptyStats = (): ForwardStats => ({ reads: 0, bytes: 0, r2_ms: 0, cities: [], rows: 0 });
let stats = emptyStats();
const countRead = (bytes: number, ms: number) => {
  stats.reads += 1;
  stats.bytes += bytes;
  stats.r2_ms += ms;
};
const countRows = (n: number) => (stats.rows += n);
const startRequest = () => {
  stats = emptyStats();
};

/**
 * 1 件の問い合わせ (Session) で開いたファイルと、読む先 (store)。静的アセットの store は取ったファイルの中身を
 * 持つので、問い合わせごとに作り、終われば手放す
 */
type Files = { store: Store; opened: Map<string, Promise<ParquetFile>> };

/** 行を絞って読む表 (市区町村と都道府県の表は丸ごと読む) */
type KeyedTable = Exclude<TableName, "city" | "pref" | "city_history">;

/** 表ごとの、行グループを絞る列と読む列 */
const KEEP: Record<KeyedTable, { sortKey: string; columns: string[] }> = {
  town: { sortKey: "lg_code", columns: TOWN_COLUMNS },
  match_area: { sortKey: "lg_code", columns: MATCH_AREA_COLUMNS },
  match_number: { sortKey: "area_id", columns: MATCH_NUMBER_COLUMNS },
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
const AFTER_TOWN: readonly KeyedTable[] = ["match_area", "match_number", "rsdtdsp", "parcel"];

/** 市区町村 lgCode の行が入るファイル。市区町村ごとの表と、都道府県ごとの表のどちらでも選べる */
const cityPart = (lgCode: string): Partition => ({
  pref_code: lgCode.slice(0, 2),
  lg_code: lgCode,
});

const prefOf = (lgCode: string) => lgCode.slice(0, 2);

/** 表を読む先。静的アセットか R2 か。問い合わせごとに files を作る */
type Opener = {
  files: () => Files;
  sizes: Resolved["sizes"];
  onRead?: typeof countRead;
  /**
   * フッターと大きさを isolate の中で持つか。R2 では読み直すと 1 ファイルにつき R2 の読み込みが 1 回増えるので
   * 持つ。フッターは解釈したメタデータの 1/9 ほどの大きさで、全部のファイルでも約 11 MB。表のファイルが
   * 変われば Built ごと作り直して手放す (前のバージョンのフッターを残さない)
   */
  keepFooters: boolean;
};

const r2Opener = (bucket: R2Bucket, sizes: Resolved["sizes"]): Opener => {
  const store = r2Store(bucket);
  return {
    files: () => ({ store, opened: new Map() }),
    sizes,
    onRead: countRead,
    keepFooters: true,
  };
};

// 静的アセットの読みは、ファイルを丸ごと取るときに数える (切り出しは数えない)
const assetsOpener = (assets: Fetcher, sizes: Resolved["sizes"]): Opener => ({
  files: () => ({ store: assetsStore(assets, new Map(), countRead), opened: new Map() }),
  sizes,
  keepFooters: false,
});

/** isolate の中で使い回すもの。表のファイルが変われば作り直す */
type Built = {
  /** 当て方の辞書 (市区町村の表から作る)。町字を読む口は問い合わせごとに差し替える */
  base: Impl;
  cities: CityRow[];
  prefs: PrefRow[];
  city: (lgCode: string) => CityResult | undefined;
  pref: (lgCode: string) => PrefRow | undefined;
  /** 問い合わせごとの files を作る */
  files: () => Files;
  /** 表 name の、want の行が入るファイルを開く (問い合わせの中では 1 回だけ開く) */
  open: (name: TableName, want: Partition, files: Files) => Promise<ParquetFile[]>;
  /** 町字を読むときに、町字から先で読む表のファイルも開いておくか。R2 では開くのはフッターだけなので読みを
   * 並べられる。静的アセットでは開くとファイルを丸ごと取るので、要るときまで開かない */
  prefetch: boolean;
  /** 照合の索引 (match_area・match_number) があるか。無い目録では町字から先を引き直さない */
  hasIndex: boolean;
  /** 地域コードの対応 (code_link・small_area) があるか。無いバージョンでは /v1/codes が答えない */
  hasCodes: boolean;
  /** 名前の木 (市区町村と旧市区町村名)。isolate の中で 1 回だけ作る */
  tree: () => Promise<Tree>;
  /** 市区町村コードの履歴 (4,000 行ほど) を丸ごと読む。isolate の中で 1 回だけ読む。表が無いバージョンでは null */
  cityHistory: () => Promise<CityHistory | null>;
};

let cached: { key: string; built: Promise<Built> } | null = null;

const build = async (opener: Opener, { tables }: Resolved, prefetch: boolean): Promise<Built> => {
  const { onRead, keepFooters } = opener;
  const cache: FooterCache | undefined = keepFooters ? memoryFooterCache() : undefined;
  // 目録のファイルは大きさが分からない。問い合わせごとに大きさを問い合わせないよう、フッターと一緒に持つ
  const bytes = new Map<string, Promise<number | null>>();
  const sizeOf = (store: Store, key: string) => {
    const known = opener.sizes[key];
    if (known || !keepFooters) return known;
    let p = bytes.get(key);
    if (!p) {
      p = store.size(key);
      bytes.set(key, p);
      p.catch(() => bytes.delete(key));
    }
    return p.then((n) => {
      if (n !== null) return { bytes: n };
      bytes.delete(key);
      throw new Error(`not found: ${key}`);
    });
  };
  const openOnce = ({ store, opened }: Files, key: string) => {
    const hit = opened.get(key);
    if (hit) return hit;
    const p = Promise.resolve(sizeOf(store, key)).then((size) =>
      openFile(store, key, size, { onRead, cache }),
    );
    opened.set(key, p);
    // 開けなかったファイルは覚えずに、使うときに開き直す (先に開いておくのに失敗しても、問い合わせを落とさない)
    p.catch(() => opened.delete(key));
    return p;
  };
  const open = (name: TableName, want: Partition, files: Files) =>
    Promise.all(filesFor(tables[name], want).map((k) => openOnce(files, k)));
  const first = opener.files();
  const [city, pref] = await Promise.all([open("city", {}, first), open("pref", {}, first)]);
  const cities = (await Promise.all(city.map((t) => readRows<CityTableRow>(t)))).flat().map(toCity);
  const prefs = (await Promise.all(pref.map((t) => readRows<PrefTableRow>(t)))).flat().map(toPref);
  const cityByCode = new Map(cities.map((c) => [c.lgCode, c]));
  const prefByCode = new Map(prefs.map((p) => [p.lgCode, p]));
  return {
    base: NewMatcher(
      lazyRepository(async () => [], cities, prefs),
      cities,
    ),
    cities,
    prefs,
    city: (lgCode) => cityByCode.get(lgCode),
    pref: (lgCode) => prefByCode.get(lgCode),
    files: opener.files,
    open,
    prefetch,
    hasIndex: tables.match_area.length > 0 && tables.match_number.length > 0,
    hasCodes: tables.code_link.length > 0 && tables.small_area.length > 0,
    tree: onceOnly(async () => {
      const files = await open("former_city", {}, opener.files());
      const rows = await Promise.all(
        files.map((t) => readRows<FormerCityRow>(t, { columns: FORMER_CITY_COLUMNS })),
      );
      return treeOf(cities, rows.flat());
    }),
    cityHistory: onceOnly(async () => {
      if (tables.city_history.length === 0) return null;
      const files = await open("city_history", {}, opener.files());
      const rows = await Promise.all(
        files.map((t) => readRows<CityHistoryRow>(t, { columns: CITY_HISTORY_COLUMNS })),
      );
      return cityHistory(rows.flat());
    }),
  };
};

/** 引数なしで一度だけ読む口。失敗したら次に呼ばれたときに読み直す */
const onceOnly = <V>(load: () => Promise<V>): (() => Promise<V>) => {
  let kept: Promise<V> | null = null;
  return () => {
    if (kept) return kept;
    const p = load();
    p.catch(() => (kept = null));
    kept = p;
    return p;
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

/**
 * 表 name の、並べた列が values のどれかである行を読む口。want の行が入るファイルだけを読む。
 * 同じ値は問い合わせの中で 1 回だけ読み、まとめて渡された値は行グループを 1 回だけ読む
 */
const rowsOf = <T extends Record<string, unknown>, V extends string | number>(
  built: Built,
  name: KeyedTable,
  files: Files,
) => {
  const { sortKey, columns } = KEEP[name];
  const kept = new Map<V, Promise<T[]>>();
  return async (want: Partition, values: readonly V[]): Promise<T[]> => {
    const unique = [...new Set(values)];
    const missing = unique.filter((v) => !kept.has(v));
    if (missing.length > 0) {
      // 読んだ行は値ごとに 1 回で分ける (値ごとに全部の行を見直さない)
      const read = built
        .open(name, want, files)
        .then((ts) =>
          Promise.all(ts.map((t) => readWhere<T>(t, sortKey, missing, columns, countRows))),
        )
        .then((parts) => Map.groupBy(parts.flat(), (r) => valueOf(r[sortKey])));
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
  matcher: Impl;
  town: (lgCode: string, machiazaId: string) => Promise<BasicResult | null>;
  towns: (lgCode: string) => Promise<BasicResult[]>;
  townsOf: (lgCodes: readonly string[]) => Promise<BasicResult[]>;
  parcels: (lgCode: string, machiazaId: string) => Promise<ParcelRow[]>;
  rows: (lgCode: string, machiazaId: string) => Promise<RsdtdspRow[]>;
  names: (key: string) => Promise<TownNameRow[]>;
  formers: (key: string) => Promise<FormerCityRow[]>;
  locate: LocateDeps;
};

const session = (built: Built): Session => {
  const files = built.files();
  const townRows = rowsOf<TownRow, string>(built, "town", files);
  /** 市区町村ごとの町字。まだ読んでいない市区町村は、都道府県ごとに 1 回の読みでまとめて読む */
  const kept = new Map<string, Promise<BasicResult[]>>();
  const townsOf = async (lgCodes: readonly string[]): Promise<BasicResult[]> => {
    const missing = [...new Set(lgCodes)].filter((c) => !kept.has(c));
    stats.cities.push(...missing);
    // 町字から先で読む表のファイルも、この市区町村のものを今のうちに開いておく (読みを並べる)。
    // 開けなくても、使うときに開き直す
    if (built.prefetch)
      for (const c of missing)
        for (const name of AFTER_TOWN) built.open(name, cityPart(c), files).catch(() => []);
    for (const [prefCode, codes] of Map.groupBy(missing, prefOf)) {
      const read = townRows({ pref_code: prefCode }, codes);
      for (const c of codes)
        kept.set(
          c,
          read.then((rows) => rows.filter((r) => r.lg_code === c).map(toBasic)),
        );
    }
    return (await Promise.all(lgCodes.map((c) => kept.get(c) ?? []))).flat();
  };
  const towns = (lgCode: string) => townsOf([lgCode]);
  const town = async (lgCode: string, machiazaId: string) =>
    (await towns(lgCode)).find((b) => b.machiazaId === machiazaId) ?? null;
  const byMachiaza = <T extends Record<string, unknown>>(name: KeyedTable) => {
    const read = rowsOf<T, string>(built, name, files);
    return (lgCode: string, machiazaIds: readonly string[]) =>
      read(
        cityPart(lgCode),
        machiazaIds.map((m) => machiazaKey(lgCode, m)),
      );
  };
  const rsdt = byMachiaza<RsdtdspRow>("rsdtdsp");
  const parcels = byMachiaza<ParcelRow>("parcel");
  const numbers = rowsOf<MatchNumberRow, number>(built, "match_number", files);
  const areaRows = rowsOf<MatchAreaRow, string>(built, "match_area", files);
  const areas = once(async (lgCode: string) =>
    cityIndex(await areaRows(cityPart(lgCode), [lgCode])),
  );
  const byName = <T extends Record<string, unknown>>(name: KeyedTable) => {
    const read = rowsOf<T, string>(built, name, files);
    return (key: string) => read({ name_bucket: nameBucket(key) }, [key]);
  };
  const one =
    <T>(read: (lgCode: string, ids: readonly string[]) => Promise<T[]>) =>
    (lgCode: string, machiazaId: string) =>
      read(lgCode, [machiazaId]);
  return {
    matcher: {
      ...built.base,
      repo: lazyRepository(townsOf, built.cities, built.prefs, one(rsdt), one(parcels)),
    },
    town,
    towns,
    townsOf,
    parcels: one(parcels),
    rows: one(rsdt),
    names: byName<TownNameRow>("town_name"),
    formers: byName<FormerCityRow>("former_city"),
    locate: {
      index: areas,
      numbers: (lgCode, ids) => numbers(cityPart(lgCode), ids),
      rsdt,
      parcels,
      town,
      city: built.city,
      memo: new Map(),
    },
  };
};

/** 今読む表のバージョン。答えに付け、キャッシュの鍵にも使う */
export const dataVersion = async (env: ForwardEnv): Promise<string> =>
  (await sourceOf(env)).resolved.version;

/** 表を読む先。静的アセットに置いてあればそこ、無ければ R2 */
type Source = { resolved: Resolved; opener: Opener; inAssets: boolean };

const sourceOf = async (env: ForwardEnv): Promise<Source> => {
  const assets = env.ASSETS ? await resolveAssets(env.ASSETS).catch(() => null) : null;
  const tables = resolveTables(env.DATA, env.DATA_SOURCE, env.DATA_PIN, env.waitUntil);
  // R2 の読む先を読めないときは、静的アセットに置いたデータで答える
  const resolved = assets ? await tables.catch(() => assets) : await tables;
  // 静的アセットは、R2 で今読むバージョン (refs/heads/main か DATA_PIN) と同じときだけ使う。
  // Sync で main が進んだときや DATA_PIN で固定したときは、デプロイし直すまで R2 から読む
  if (env.ASSETS && assets?.version === resolved.version)
    return { resolved: assets, opener: assetsOpener(env.ASSETS, assets.sizes), inAssets: true };
  return { resolved, opener: r2Opener(env.DATA, resolved.sizes), inAssets: false };
};

const builtFor = async (env: ForwardEnv): Promise<Built> => {
  const { resolved, opener, inAssets } = await sourceOf(env);
  const key = JSON.stringify(resolved.tables);
  if (cached?.key !== key) {
    const built = build(opener, resolved, !inAssets);
    built.catch(() => (cached = null));
    cached = { key, built };
  }
  return cached.built;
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

export const geocode = async (
  env: ForwardEnv,
  address: string,
  limit: number,
  /** 都道府県コード (2 桁) か市区町村コード (5 桁)。渡されたら、その中の結果だけを返す */
  area?: string,
): Promise<{
  results: MatchedResult[];
  postalCode: (r: MatchedResult) => Promise<string | null>;
}> => {
  startRequest();
  const cold = cached === null;
  const built = await builtFor(env);
  const s = session(built);
  const match = (a: string, n = limit) =>
    Match(s.matcher, { address: preNormalize(a), category: "all", pref: "", limit: n });
  // 照合の索引の無い目録では、引き直すと町字の答えがすべて市区町村に落ちるので、上流の答えのまま返す
  const located = built.hasIndex
    ? (r: MatchedResult, a: string) => withLocated(r, r.former_address ?? a, s.locate)
    : async (r: MatchedResult) => [r];
  const inArea = areaFilter(built.cities, area);
  const cities = built.cities.filter((c) => inArea(c.lgCode));
  if (env.READER !== "upstream") {
    const found = (
      await read(
        {
          tree: await built.tree(),
          names: s.names,
          locate: (code, rest) => locateIn(code, rest, s.locate),
          result: (r, f, code, rest) => resultOf(r, f, code, rest, s.locate),
        },
        address,
      )
    ).filter((x) => inArea(x.ids.lg_code));
    console.log(JSON.stringify({ geocode: true, cold, ...stats }));
    const a = norm(address);
    const pref = built.prefs.find((p) => a.includes(norm(p.prefName)));
    const results =
      found.length > 0
        ? found.slice(0, limit)
        : pref && inArea(pref.lgCode)
          ? [atPref(prefOnly(pref.lgCode, pref.prefName), pref)]
          : [];
    const postalCode = async (r: MatchedResult) =>
      r.ids.lg_code && r.ids.machiaza_id
        ? ((await s.town(r.ids.lg_code, r.ids.machiaza_id))?.postCode ?? null)
        : null;
    return { results, postalCode };
  }
  // 地域で絞るときは、地域の外の候補で limit が埋まらないよう、上流からは上限まで受け取る
  const upstream = await match(address, area === undefined ? limit : MAX_LIMIT);
  // 旧市区町村名からの読み直しは、上流の候補ごとに同じ住所を照合し直すことがあるので、住所ごとに 1 回だけ流す
  const rematched = new Map<string, Promise<MatchedResult[]>>();
  const rematch = (a: string) => {
    const hit = rematched.get(a);
    if (hit !== undefined) return hit;
    const p = match(a);
    rematched.set(a, p);
    return p;
  };
  // 上流の結果ごとに、市区町村を補った候補の組を作る
  const all = await Promise.all(
    upstream.map(async (r) => {
      const reread = stepIf(
        r,
        await withFormerCity(r, address, s.formers, built.city, rematch),
        "former_city",
      );
      const { n, byTown } = await formerOrTown(r, reread, () =>
        withoutCity(r, address, s.names, cities, match, located),
      );
      // 市区町村まで決まった地域の外の結果は、この後の段で地域の中に移らない
      if (Detail(n.match_level) >= Detail("city") && !inArea(n.ids.lg_code)) return [];
      // 旧市区町村名を読み替えたら、この後の段は読み替えた後の住所から読む
      const read = n.former_address ?? address;
      // 候補は座標を引いてから並べ直すので、limit ではなく上限まで残す
      const candidates = (
        byTown ?? (await withoutCity(n, read, s.names, cities, match, located))
      ).slice(0, MAX_LIMIT);
      const retried = await Promise.all(
        candidates.map(async (c) => {
          // 段ごとに、結果が変わったら使った段として steps に足す (include=evidence)
          const ward = stepIf(c, await withRenamedWard(c, read, match), "renamed_ward");
          const oaza = stepIf(ward, await withOazaChome(ward, read, match), "oaza_omitted");
          const skipped = stepIf(oaza, await withAzaSkipped(oaza, match), "aza_skipped");
          // 市区町村を推定した候補は、番号まで再照合すると並びが変わり別の市区町村が勝つので、再照合しない
          const out =
            (c.candidates ?? 1) > 1
              ? skipped
              : stepIf(skipped, await withNumberTail(skipped, read, match), "number_tail");
          // 当て直した結果に、市区町村を推定した候補の数と、読み替えた後の住所を引き継ぐ
          if (out === c) return out;
          return {
            ...out,
            ...(c.candidates === undefined ? {} : { candidates: c.candidates }),
            ...(c.former_address === undefined ? {} : { former_address: c.former_address }),
          };
        }),
      );
      // 当たらなかったもの (都道府県も決まらない) は返さない
      return retried.filter((x) => x.match_level !== "unknown" && inArea(x.ids.lg_code));
    }),
  );
  // 上流の候補のいくつかを同じ旧市区町村名から読み直すと同じ結果が並ぶので、2 つ目からは外す
  const seen = new Set<string>();
  const groups = all.filter((g) => {
    const head = g[0];
    if (head?.former_address === undefined) return true;
    const key = `${head.former_address}\t${head.matched_address}\t${head.ids.lg_code}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // ログには住所を書かない。読んだ量と時間だけ (住所と結果は src/request_log.ts で別に記録する)
  console.log(JSON.stringify({ geocode: true, cold, ...stats }));
  // 都道府県だけ当たった答えは、都道府県の代表点を付ける
  const withPoint = (r: MatchedResult) =>
    r.match_level === "pref"
      ? Promise.resolve([atPref(r, built.pref(r.ids.lg_code ?? ""))])
      : located(r, address);
  // 市区町村を推定した組は、座標を引いてから点の細かい順に並べる。ほかの結果は頭の limit 件だけ座標を引く
  const ordered: MatchedResult[] = [];
  for (const g of groups) {
    if (ordered.length >= limit) break;
    if (g.length > 1 && g.some((x) => (x.candidates ?? 1) > 1))
      ordered.push(...orderCandidates((await Promise.all(g.map(withPoint))).flat()));
    else
      ordered.push(
        ...(await Promise.all(g.slice(0, limit - ordered.length).map(withPoint))).flat(),
      );
  }
  const found = ordered.slice(0, limit);
  const postalCode = async (r: MatchedResult) =>
    r.ids.lg_code && r.ids.machiaza_id
      ? ((await s.town(r.ids.lg_code, r.ids.machiaza_id))?.postCode ?? null)
      : null;
  return { results: found, postalCode };
};

const prefOnly = (lgCode: string, prefName: string): MatchedResult => {
  const sa = { ...emptySA(), pref: prefName };
  return {
    matched_address: FormatAddress(sa),
    unmatched_address: null,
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
  startRequest();
  const s = session(await builtFor(env));
  return nearestAddress(await s.towns(lgCode), s.rows, lat, lng);
};

/** /v1/autocomplete が読む口 (src/autocomplete.ts)。市区町村と都道府県は持っている表、町字と番号は市区町村のファイルから引く */
export const autocompleteDeps = async (env: ForwardEnv): Promise<AutocompleteDeps> => {
  startRequest();
  const built = await builtFor(env);
  // 入力補助は町字の表と住居表示・地番の表しか読まないので、照合の索引のファイルを先に開かない
  const s = session({ ...built, prefetch: false });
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
export class ErrNoCodeTables extends Error {}

/** /v1/codes が読む口 (src/codes.ts)。対応は体系とコードの頭 2 桁、小地域は都道府県ごとのファイルから引く */
export const codeDeps = async (env: ForwardEnv): Promise<CodeDeps> => {
  startRequest();
  const built = await builtFor(env);
  if (!built.hasCodes) throw new ErrNoCodeTables("code_link と small_area がありません");
  const s = session(built);
  const files = built.files();
  const links = rowsOf<LinkRow, string>(built, "code_link", files);
  const areas = rowsOf<SmallAreaRow, string>(built, "small_area", files);
  return {
    links: (system, code) => links({ system, code_prefix: code.slice(0, 2) }, [code]),
    towns: s.townsOf,
    smallAreas: async (keyCodes) =>
      (
        await Promise.all(
          [...Map.groupBy(keyCodes, prefOf)].map(([pref_code, codes]) =>
            areas({ pref_code }, codes),
          ),
        )
      ).flat(),
    city: built.city,
    history: built.cityHistory,
  };
};

/** /v1/codes/city/current が読む口。履歴の表が無いバージョンでは ErrNoCodeTables */
export const cityHistoryOf = async (env: ForwardEnv): Promise<CityHistory> => {
  startRequest();
  const h = await (await builtFor(env)).cityHistory();
  if (h === null) throw new ErrNoCodeTables("city_history がありません");
  return h;
};
