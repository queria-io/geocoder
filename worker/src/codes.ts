// 地域コードの相互変換 (/v1/codes)。町字 ID・郵便番号・小地域コード・市区町村コード・3 次メッシュのどれか 1 つから、
// 名前・代表点と、区域が重なる他の体系のコードを返す。対応は直下のデータセットの code_link (japan_address_code の
// 対応表を引く向きに並べ直したもの) を引くだけで、ここでは当てない
import { lgCodeOf } from "./answer";
import { type CityHistory, type CityHistoryAnswer, historyName, historyOf } from "./city_history";
import type { BasicResult, CityResult } from "./repository/types";

export const SYSTEMS = ["machiaza", "postal_code", "small_area", "city", "mesh_1km"] as const;
export type System = (typeof SYSTEMS)[number];

/** code_link で対応を持つ体系 (市区町村は持たない) */
export const LINKED = ["machiaza", "postal_code", "small_area", "mesh_1km"] as const;
type Linked = (typeof LINKED)[number];

/** 体系ごとのコードの形。郵便番号のハイフンは外してから比べる */
const PATTERNS: Record<System, RegExp> = {
  machiaza: /^\d{13}$/,
  postal_code: /^\d{7}$/,
  small_area: /^(\d{9}|\d{11})$/,
  city: /^\d{5,6}$/,
  mesh_1km: /^\d{8}$/,
};

/** 渡されたコードを比べる形にする。形が合わなければ null */
export const normalizeCode = (system: System, code: string): string | null => {
  const c = system === "postal_code" ? code.replace(/^(\d{3})-(\d{4})$/, "$1$2") : code;
  return PATTERNS[system].test(c) ? c : null;
};

export type LinkRow = {
  system: string;
  code: string;
  related_system: string;
  related_code: string;
  share: number | null;
};

export type SmallAreaRow = {
  key_code: string;
  city_code: string;
  pref_name: string;
  city_name: string | null;
  area_name: string | null;
  lng: number | null;
  lat: number | null;
};

export type CodeDeps = {
  /** system・code から引いた対応の行 */
  links: (system: Linked, code: string) => Promise<LinkRow[]>;
  /** 市区町村 (6 桁) ごとの町字 */
  towns: (lgCodes: readonly string[]) => Promise<BasicResult[]>;
  smallAreas: (keyCodes: readonly string[]) => Promise<SmallAreaRow[]>;
  city: (lgCode: string) => CityResult | undefined;
  /** 市区町村コードの履歴。表が無いバージョンでは null */
  history: () => Promise<CityHistory | null>;
};

export type Related = {
  code: string;
  name: string | null;
  lat: number | null;
  lng: number | null;
  share: number | null;
};

export type CodeAnswer = {
  system: System;
  code: string;
  name: string | null;
  lat: number | null;
  lng: number | null;
  prefecture_code: string | null;
  city_code: string | null;
  lg_code: string | null;
  related: Record<Linked, Related[]>;
  /** 市区町村を渡したときだけ。履歴の表に無ければ null */
  history: CityHistoryAnswer | null;
};

const join = (parts: readonly (string | null | undefined)[]) => parts.map((p) => p ?? "").join("");

const townName = (t: BasicResult) =>
  join([t.pref, t.county, t.city, t.ward, t.kyotoSt, t.oazaCho, t.chome, t.koaza]);

const cityName = (c: CityResult) => join([c.pref, c.county, c.city, c.ward]);

const smallAreaName = (s: SmallAreaRow) => join([s.pref_name, s.city_name, s.area_name]);

/** 3 次メッシュ (8 桁) の中心。南西の角に、緯度 30 秒・経度 45 秒の半分を足す */
export const meshCenter = (code: string): { lat: number; lng: number } => {
  const d = [...code].map(Number);
  const lat = (d[0] * 10 + d[1]) / 1.5 + d[4] / 12 + d[6] / 120 + 1 / 240;
  const lng = d[2] * 10 + d[3] + 100 + d[5] / 8 + d[7] / 80 + 1 / 160;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
};

/** 町字 ID (13 桁) を市区町村 (6 桁) と町字 (7 桁) に分ける */
const splitMachiaza = (code: string) => [code.slice(0, 6), code.slice(6)] as const;

/** 割合の大きい順、同じならコードの順 */
const byShare = (a: Related, b: Related) =>
  (b.share ?? -1) - (a.share ?? -1) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0);

const point = (lat: number | null | undefined, lng: number | null | undefined) => ({
  lat: lat ?? null,
  lng: lng ?? null,
});

/** 対応するコードに名前と代表点を付ける。町字と小地域は表から、メッシュは中心を計算する。郵便番号は名前も点も無い */
const describe = async (deps: CodeDeps, rows: readonly LinkRow[]) => {
  const of = (s: Linked) => rows.filter((r) => r.related_system === s);
  const machiaza = of("machiaza");
  const small = of("small_area");
  const [towns, areas] = await Promise.all([
    machiaza.length > 0
      ? deps.towns([...new Set(machiaza.map((r) => splitMachiaza(r.related_code)[0]))])
      : [],
    small.length > 0 ? deps.smallAreas(small.map((r) => r.related_code)) : [],
  ]);
  const townBy = new Map(towns.map((t) => [t.lgCode + t.machiazaId, t]));
  const areaBy = new Map(areas.map((a) => [a.key_code, a]));
  const item = (
    r: LinkRow,
    name: string | null,
    p: { lat: number | null; lng: number | null },
  ) => ({
    code: r.related_code,
    name,
    ...p,
    share: r.share === null ? null : Math.round(Number(r.share) * 1e4) / 1e4,
  });
  return {
    machiaza: machiaza
      .map((r) => {
        const t = townBy.get(r.related_code);
        return item(r, t ? townName(t) : null, point(t?.lat, t?.lon));
      })
      .sort(byShare),
    postal_code: of("postal_code")
      .map((r) => item(r, null, point(null, null)))
      .sort(byShare),
    small_area: small
      .map((r) => {
        const a = areaBy.get(r.related_code);
        return item(r, a ? smallAreaName(a) : null, point(a?.lat, a?.lng));
      })
      .sort(byShare),
    mesh_1km: of("mesh_1km")
      .map((r) => item(r, null, meshCenter(r.related_code)))
      .sort(byShare),
  };
};

/** 町字がすべて同じ市区町村 (都道府県) にあれば、そのコード。郵便番号とメッシュの市区町村に使う */
const commonPrefix = (codes: readonly string[], length: number): string | null => {
  const heads = new Set(codes.map((c) => c.slice(0, length)));
  return heads.size === 1 ? [...heads][0] : null;
};

const areaCodes = (lgCode: string | null) => ({
  prefecture_code: lgCode?.slice(0, 2) ?? null,
  city_code: lgCode?.slice(0, 5) ?? null,
  lg_code: lgCode,
});

const EMPTY: Record<Linked, Related[]> = {
  machiaza: [],
  postal_code: [],
  small_area: [],
  mesh_1km: [],
};

/** コードを引く。コードが見つからなければ null */
export const lookupCode = async (
  deps: CodeDeps,
  system: System,
  code: string,
): Promise<CodeAnswer | null> => {
  if (system === "city") {
    const lgCode = code.length === 5 ? lgCodeOf(code) : code;
    if (lgCode === null) return null;
    const h = await deps.history();
    const history = h === null ? null : historyOf(h, lgCode);
    const c = deps.city(lgCode);
    // 今は無い市区町村は、履歴の表から名前だけを返す (代表点は無い)
    const old = h?.get(lgCode);
    const name = c ? cityName(c) : old ? historyName(old) : null;
    if (name === null) return null;
    return {
      system,
      code,
      name,
      ...(c ? point(c.lat, c.lon) : point(null, null)),
      ...areaCodes(lgCode),
      related: EMPTY,
      history,
    };
  }
  const rows = await deps.links(system, code);
  const related = await describe(deps, rows);
  const base = { system, code };
  if (system === "machiaza") {
    const [lgCode, machiazaId] = splitMachiaza(code);
    const t = (await deps.towns([lgCode])).find((x) => x.machiazaId === machiazaId);
    if (!t && rows.length === 0) return null;
    return {
      ...base,
      name: t ? townName(t) : null,
      ...point(t?.lat, t?.lon),
      ...areaCodes(lgCode),
      related,
      history: null,
    };
  }
  if (system === "small_area") {
    const [a] = await deps.smallAreas([code]);
    if (!a && rows.length === 0) return null;
    return {
      ...base,
      name: a ? smallAreaName(a) : null,
      ...point(a?.lat, a?.lng),
      ...areaCodes(a ? lgCodeOf(a.city_code) : null),
      related,
      history: null,
    };
  }
  if (rows.length === 0) return null;
  const towns = related.machiaza.map((r) => r.code);
  const lgCode = commonPrefix(towns, 6);
  return {
    ...base,
    name: null,
    ...(system === "mesh_1km" ? meshCenter(code) : point(null, null)),
    prefecture_code: commonPrefix(towns, 2),
    city_code: lgCode?.slice(0, 5) ?? null,
    lg_code: lgCode,
    related,
    history: null,
  };
};
