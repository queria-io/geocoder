// 住所の入力補助 (/v1/autocomplete)。途中まで書いた住所から、続きの候補 (都道府県・市区町村・町字・番地) を返す。
// 頭から順に、都道府県・市区町村・町字の名前と前方一致で比べるだけで、照合の規則 (forward.ts) は使わない。
// 市区町村より先は、書かれた市区町村の町字と番号の表だけを読む
import type { CityRow, PrefRow } from "./repository/memory";
import type { ParcelRow } from "./repository/parcel";
import type { RsdtdspRow } from "./repository/rsdtdsp";
import type { BasicResult } from "./repository/types";
import { TextForDB } from "./transform/text";

export const LEVELS = ["pref", "city", "machiaza", "block", "parcel"] as const;
export type Level = (typeof LEVELS)[number];

export type Suggestion = {
  /** 都道府県から書いた住所。番地は住居表示なら「○番」、地番なら「○番地」を付ける */
  address: string;
  level: Level;
  prefecture_code: string;
  lg_code: string | null;
  machiaza_id: string | null;
  /** 街区符号か地番の本番 */
  number: string | null;
  postal_code: string | null;
  lat: number | null;
  lng: number | null;
};

export type AutocompleteDeps = {
  prefs: readonly PrefRow[];
  cities: readonly CityRow[];
  towns: (lgCode: string) => Promise<BasicResult[]>;
  blocks: (lgCode: string, machiazaId: string) => Promise<RsdtdspRow[]>;
  parcels: (lgCode: string, machiazaId: string) => Promise<ParcelRow[]>;
};

const join = (parts: readonly (string | null | undefined)[]) => parts.map((p) => p ?? "").join("");

/** 入力をそろえる。全角の英数字は半角、空白と頭の郵便番号は外す */
export const normalizeInput = (s: string): string =>
  s
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/^〒?\d{3}-?\d{4}/, "");

/** 町字の名前を比べる形。辞書の行と同じ変換 (数字・丁目・カナ) を書いた側にも通す。書きかけの「丁」は外す */
const townKey = (s: string): string => TextForDB(s.replace(/丁$/, ""))[0];

/** 市区町村の名前の書き方。郡を書かない住所も多いので、郡を省いた名前も比べる */
const cityNames = (c: CityRow) => [
  ...new Set([join([c.county, c.city, c.ward]), join([c.city, c.ward])]),
];

/** 町字の名前の書き方。京都の通り名は書かないこともある */
const townNames = (t: BasicResult) => [
  ...new Set([join([t.kyotoSt, t.oazaCho, t.chome, t.koaza]), join([t.oazaCho, t.chome, t.koaza])]),
];

/** rest の頭に書かれた名前のうち最も長いもの。無ければ null */
const longestHead = <T>(items: readonly T[], names: (t: T) => string[], rest: string) =>
  items
    .flatMap((item) => names(item).map((name) => ({ item, name })))
    .filter(({ name }) => name !== "" && rest.startsWith(name))
    .sort((a, b) => b.name.length - a.name.length)[0] ?? null;

const prefSuggestion = (p: PrefRow): Suggestion => ({
  address: p.prefName,
  level: "pref",
  prefecture_code: p.prefCode,
  lg_code: null,
  machiaza_id: null,
  number: null,
  postal_code: null,
  lat: p.lat,
  lng: p.lon,
});

const citySuggestion = (c: CityRow): Suggestion => ({
  address: join([c.pref, c.county, c.city, c.ward]),
  level: "city",
  prefecture_code: c.prefCode,
  lg_code: c.lgCode,
  machiaza_id: null,
  number: null,
  postal_code: null,
  lat: c.lat,
  lng: c.lon,
});

const townAddress = (t: BasicResult) =>
  join([t.pref, t.county, t.city, t.ward, t.kyotoSt, t.oazaCho, t.chome, t.koaza]);

const townSuggestion = (t: BasicResult): Suggestion => ({
  address: townAddress(t),
  level: "machiaza",
  prefecture_code: t.lgCode.slice(0, 2),
  lg_code: t.lgCode,
  machiaza_id: t.machiazaId,
  number: null,
  postal_code: t.postCode ?? null,
  lat: t.lat,
  lng: t.lon,
});

const mean = (xs: readonly number[]) =>
  xs.length === 0 ? null : Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 1e6) / 1e6;

/** 数字の順 (「2」が「10」より先)、同じなら文字の順 */
const byNumber = (a: string, b: string) =>
  Number.parseInt(a, 10) - Number.parseInt(b, 10) || (a < b ? -1 : a > b ? 1 : 0);

/**
 * 町字の番地の候補。住居表示の町字は街区符号、地番の町字は地番の本番。typed は書きかけの番号 (数字だけ)。
 * 点は街区の点、地番は同じ本番の筆の点の平均
 */
const numberSuggestions = async (
  deps: AutocompleteDeps,
  t: BasicResult,
  typed: string,
): Promise<Suggestion[]> => {
  const town = townSuggestion(t);
  const [blocks, parcels] = await Promise.all([
    t.rsdtdspCount > 0 ? deps.blocks(t.lgCode, t.machiazaId) : [],
    t.parcelCount > 0 ? deps.parcels(t.lgCode, t.machiazaId) : [],
  ]);
  const block = blocks
    .filter((r) => r.rsdt_id === null && r.blk_num !== null && r.blk_num.startsWith(typed))
    .map((r) => [r.blk_num ?? "", [r]] as const);
  const parcel = [
    ...Map.groupBy(
      parcels.filter((p) => p.prc_num1 !== null && p.prc_num1.startsWith(typed)),
      (p) => p.prc_num1 ?? "",
    ),
  ];
  const at =
    (level: "block" | "parcel", suffix: string) =>
    ([n, rows]: readonly [string, readonly { lng: number | null; lat: number | null }[]]) => {
      const located = rows.filter((r) => r.lat !== null && r.lng !== null);
      return {
        ...town,
        address: town.address + n + suffix,
        level,
        number: n,
        lat: mean(located.map((r) => r.lat ?? 0)),
        lng: mean(located.map((r) => r.lng ?? 0)),
      };
    };
  return [
    ...block.sort(([a], [b]) => byNumber(a, b)).map(at("block", "番")),
    ...parcel.sort(([a], [b]) => byNumber(a, b)).map(at("parcel", "番地")),
  ];
};

/** 町字の名前の後に書かれた番号の頭。「1」「1-」「1番」「1番地」なら「1」。番号でなければ null */
const typedNumber = (after: string): string | null => {
  const m = /^-?(\d*)(?:番地?|-)?/.exec(after);
  return m && m[0].length === after.length ? m[1] : null;
};

/** 町字より先の候補 */
const inCity = async (deps: AutocompleteDeps, c: CityRow, rest: string, limit: number) => {
  const towns = await deps.towns(c.lgCode);
  const r = townKey(rest);
  const keys = (t: BasicResult) => townNames(t).map(townKey);
  const partial = towns
    .filter((t) => keys(t).some((k) => k.startsWith(r)))
    .sort((a, b) => (a.machiazaId < b.machiazaId ? -1 : 1))
    .map(townSuggestion);
  const head = r === "" ? null : longestHead(towns, keys, r);
  if (head === null) return partial;
  const typed = typedNumber(r.slice(head.name.length));
  if (typed === null) return partial;
  // 町字の名前まで書いてあれば、町字の後に番地の候補を続ける (候補が limit を超えるときは番地を読まない)
  if (partial.length >= limit) return partial;
  return [...partial, ...(await numberSuggestions(deps, head.item, typed))];
};

/** 途中まで書いた住所の続きの候補を、都道府県・市区町村・町字・番地の順に limit 件まで返す */
export const autocomplete = async (
  deps: AutocompleteDeps,
  input: string,
  limit: number,
): Promise<Suggestion[]> => {
  const q = normalizeInput(input);
  const pref = longestHead(deps.prefs, (p) => [p.prefName], q);
  const rest = pref ? q.slice(pref.name.length) : q;
  const cities = deps.cities.filter((c) => !pref || c.prefCode === pref.item.prefCode);
  const city = longestHead(cities, cityNames, rest);
  // 政令市の市の名前 (横浜市) で止まっていれば、区を候補にする (町字は区が持つ)
  const designated =
    city !== null && !city.item.ward && cities.some((c) => c.ward && c.city === city.item.city);
  if (city !== null && !designated)
    return (await inCity(deps, city.item, rest.slice(city.name.length), limit)).slice(0, limit);
  const prefs = pref || q === "" ? [] : deps.prefs.filter((p) => p.prefName.startsWith(q));
  const cityCandidates =
    pref || rest !== ""
      ? cities
          .filter((c) => cityNames(c).some((n) => n.startsWith(rest)))
          .filter((c) => !designated || c.ward)
          .sort((a, b) => (b.population ?? 0) - (a.population ?? 0))
      : [];
  return [...prefs.map(prefSuggestion), ...cityCandidates.map(citySuggestion)].slice(0, limit);
};
