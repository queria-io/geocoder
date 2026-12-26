// 住所の入力補助 (/v1/autocomplete)。途中まで書いた住所から、続きの候補 (都道府県・市区町村・町字・番地) を返す。
// 頭から順に、都道府県・市区町村・町字の名前と前方一致で照合するだけで、照合の規則 (forward.ts) は使わない。
// 市区町村より先は、書かれた市区町村の町字と番号の表だけを読む。市区町村名が無ければ、町名の索引 (town_name) で市区町村を補う。
// 候補を多く出すことを優先し、書いた住所に当たりうる候補は落とさない
import type { CityRow, PrefRow } from "./repository/types";
import type { ParcelRow } from "./repository/parcel";
import type { RsdtdspRow } from "./repository/rsdtdsp";
import type { BasicResult } from "./repository/types";
import { dropSpaces, foldVariants, kanjiNumerals } from "./locate/norm";
import { keysOf, townNameOf, type TownNameRow } from "./names";

export const LEVELS = ["pref", "city", "machiaza", "block", "parcel"] as const;
export type Level = (typeof LEVELS)[number];

/** 候補の深さの上限。省けば番地まで */
export const MAX_LEVELS = ["pref", "city", "machiaza"] as const;
export type MaxLevel = (typeof MAX_LEVELS)[number];

export type Suggestion = {
  /** 都道府県から書いた住所。番地は住居表示なら「○番」、地番なら「○番地」を付ける */
  address: string;
  level: Level;
  prefecture_code: string;
  lg_code: string | null;
  machiaza_id: string | null;
  /** lg_code と machiaza_id をつないだ 13 桁。/v1/codes/machiaza にそのまま渡せる */
  machiaza_code: string | null;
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
  /** 町名の索引 (town_name) の、頭 2 文字が key の行。市区町村名の無い住所から市区町村を引く */
  townNames: (key: string) => Promise<TownNameRow[]>;
};

const join = (parts: readonly (string | null | undefined)[]) => parts.map((p) => p ?? "").join("");

/** 都道府県と市区町村の名前を照合する形。「鎌ヶ谷市」と「鎌ケ谷市」のように書き方の分かれる小さい「ヶ」を「ケ」にする */
const nameKey = (s: string): string => s.replace(/[ヶヵ]/g, "ケ");

/** Dash variants become "-", and so does a long vowel mark between digits ("1ー2") */
const dashes = (s: string): string =>
  s.replace(/[‐‑‒–—―−─━➖﹣－⁻₋⁃〜〰]/g, "-").replace(/(?<=\d)[ーｰ](?=\d)/g, "-");

/** 入力を正規化する。全角の英数字は半角、ダッシュの異体は -、小さい「ヶ」は「ケ」、頭の郵便番号と、数字の間でない空白は外す */
export const normalizeInput = (s: string): string =>
  nameKey(dashes(dropSpaces(s.normalize("NFKC"))).replace(/^〒?\d{3}[- ]?\d{4} ?/, ""));

const toKatakana = (s: string): string =>
  s.replace(/\p{Script=Hiragana}/gu, (c) => String.fromCodePoint((c.codePointAt(0) ?? 0) + 0x60));

/**
 * The form town names and the typed rest of the address are compared in, by prefix. Unlike the
 * matching form (locate/norm.ts), it keeps optional characters such as "ノ" and "ケ", so a name typed
 * halfway ("丸の") still starts its full name. Folds variant kanji, drops "大字", "小字" and a lone "字",
 * turns hiragana into katakana and kanji numerals into digits, and writes "丁目" after a number as "-"
 * ("丸の内一丁目" and "丸の内1-" are both "丸ノ内1-")
 */
export const prefixKey = (s: string): string =>
  toKatakana(kanjiNumerals(foldVariants(normalizeInput(s))))
    .replace(/大字|小字/g, "")
    .replace(/(?<![0-9])字/g, "")
    .replace(/(?<=[0-9])丁目/g, "-");

/**
 * 書いた住所の町字より先を、町字の名前と同じ形にする。数字の後の書きかけの「丁」は外す
 * (「京町本丁」のように「丁」で終わる町字の名前は残す)
 */
const inputKey = (s: string): string =>
  prefixKey(s.replace(/([\d一二三四五六七八九十百千])丁$/, "$1"));

/** 市区町村の名前の書き方。郡を書かない住所も多いので、郡を省いた名前も照合する */
const cityNames = (c: CityRow) => [
  ...new Set([join([c.county, c.city, c.ward]), join([c.city, c.ward])].map(nameKey)),
];

/** 町字の名前の書き方。京都の通り名は書かないこともある */
const townNames = (t: BasicResult) => [
  ...new Set([join([t.kyotoSt, t.oazaCho, t.chome, t.koaza]), join([t.oazaCho, t.chome, t.koaza])]),
];

/** 町字の名前を照合する形 */
const townKeys = (t: BasicResult): string[] => [...new Set(townNames(t).map(prefixKey))];

/**
 * rest の頭に書かれた名前のうち最も長いものと、その名前を持つすべての項目。無ければ null。
 * 同じ名前の市区町村 (府中市) や、通り名を省いた京都の町字は、複数の項目が当たる
 */
const longestHead = <T>(
  items: readonly T[],
  names: (t: T) => string[],
  rest: string,
): { name: string; items: T[] } | null => {
  const hits = items.flatMap((item) =>
    names(item)
      .filter((name) => name !== "" && rest.startsWith(name))
      .map((name) => ({ item, name })),
  );
  const longest = Math.max(0, ...hits.map((h) => h.name.length));
  const top = hits.filter((h) => h.name.length === longest);
  const first = top[0];
  if (first === undefined) return null;
  return { name: first.name, items: [...new Set(top.map((h) => h.item))] };
};

const byPopulation = (a: CityRow, b: CityRow) => (b.population ?? 0) - (a.population ?? 0);

const prefSuggestion = (p: PrefRow): Suggestion => ({
  address: p.prefName,
  level: "pref",
  prefecture_code: p.prefCode,
  lg_code: null,
  machiaza_id: null,
  machiaza_code: null,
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
  machiaza_code: null,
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
  machiaza_code: t.lgCode + t.machiazaId,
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
 * 町字の番地の候補。住居表示の町字は街区符号、地番の町字は地番の本番。typed は書いた番号 (数字だけ)で、
 * 書きかけなら typed で始まる番号、号や枝番まで書いてあれば (exact) typed と同じ番号を返す。
 * 点は街区の点、地番は同じ本番の筆の点の平均
 */
const numberSuggestions = async (
  deps: AutocompleteDeps,
  t: BasicResult,
  typed: string,
  exact = false,
): Promise<Suggestion[]> => {
  const hit = (n: string) => (exact ? n === typed : n.startsWith(typed));
  const town = townSuggestion(t);
  const [blocks, parcels] = await Promise.all([
    t.rsdtdspCount > 0 ? deps.blocks(t.lgCode, t.machiazaId) : [],
    t.parcelCount > 0 ? deps.parcels(t.lgCode, t.machiazaId) : [],
  ]);
  const block = blocks
    .filter((r) => r.rsdt_id === null && r.blk_num !== null && hit(r.blk_num))
    .map((r) => [r.blk_num ?? "", [r]] as const);
  const parcel = [
    ...Map.groupBy(
      parcels.filter((p) => p.prc_num1 !== null && hit(p.prc_num1)),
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

/**
 * 町字の名前の後に書かれた番号。「1」「1-」「1番」「1番地」なら書きかけの「1」、「1-3」「1番3号」「1 ビル名」のように
 * 番地の後にも書いてあれば、番地の「1」を exact で返す。番号でなければ null
 */
const typedNumber = (after: string): { typed: string; exact: boolean } | null => {
  const m = /^[- ]?(\d*)(?:番地?|-)?/.exec(after);
  if (m === null) return null;
  if (m[0].length === after.length) return { typed: m[1], exact: false };
  return m[1] !== "" ? { typed: m[1], exact: true } : null;
};

/** 市区町村の中の候補。町字の候補と、読むなら番地の候補を読む口 */
type InCity = { towns: Suggestion[]; numbers: () => Promise<Suggestion[]> };

const noNumbers = async (): Promise<Suggestion[]> => [];

/**
 * 町字より先の候補。番地の候補は、住居表示・地番の表を読むので、呼ぶ側が要るときだけ numbers で読む
 * (市区町村名の無い住所で、町字の候補だけで limit が埋まるときは読まない)
 */
const inCityPlan = async (
  deps: AutocompleteDeps,
  c: CityRow,
  rest: string,
  limit: number,
  maxLevel?: MaxLevel,
): Promise<InCity> => {
  const towns = await deps.towns(c.lgCode);
  const r = inputKey(rest);
  const keyed = new Map(towns.map((t) => [t, townKeys(t)]));
  const keys = (t: BasicResult) => keyed.get(t) ?? [];
  // 書きかけの漢数字は変換すると頭が変わる (「二十」は 20、「二十一丁目」は 21@) ので、変換前の名前とも照合する
  const partial = towns
    .filter(
      (t) => keys(t).some((k) => k.startsWith(r)) || townNames(t).some((n) => n.startsWith(rest)),
    )
    .sort((a, b) => (a.machiazaId < b.machiazaId ? -1 : a.machiazaId > b.machiazaId ? 1 : 0))
    .map(townSuggestion);
  const head = r === "" ? null : longestHead(towns, keys, r);
  if (head === null) return { towns: partial, numbers: noNumbers };
  // 町字までの候補でよければ、番地は読まずに、書いた町字を返す
  if (maxLevel === "machiaza") {
    const written = head.items.map(townSuggestion);
    const listed = new Set(partial.map((x) => x.address));
    return {
      towns: [...partial, ...written.filter((x) => !listed.has(x.address))],
      numbers: noNumbers,
    };
  }
  const number = typedNumber(r.slice(head.name.length));
  if (number === null) return { towns: partial, numbers: noNumbers };
  // 町字の名前まで書いてあれば、町字の後に番地の候補を続ける (候補が limit を超えるときは番地を読まない)。
  // 通り名を省いた京都の町字のように、同じ名前の町字が複数あれば、それぞれの番地を続ける
  if (partial.length >= limit) return { towns: partial, numbers: noNumbers };
  // 番地の後にも書いてあれば、書いた町字と番地を返す (号や建物の候補は返さない)
  return {
    towns: number.exact ? head.items.map(townSuggestion) : partial,
    numbers: async () =>
      (
        await Promise.all(
          head.items.map((t) => numberSuggestions(deps, t, number.typed, number.exact)),
        )
      ).flat(),
  };
};

const inCity = async (
  deps: AutocompleteDeps,
  c: CityRow,
  rest: string,
  limit: number,
  maxLevel?: MaxLevel,
): Promise<Suggestion[]> => {
  const { towns, numbers } = await inCityPlan(deps, c, rest, limit, maxLevel);
  return [...towns, ...(await numbers())];
};

/**
 * 市区町村名を書かない住所 (「紀尾井町1」) の候補。町名の索引で、書いた町名を持つ市区町村を引き、
 * 人口の多い順に limit の数の市区町村まで、市区町村名を補った住所として町字と番地の候補を返す。
 * 町字の候補を先に、市区町村から 1 つずつ順に並べる
 */
const withoutCity = async (
  deps: AutocompleteDeps,
  cities: readonly CityRow[],
  rest: string,
  limit: number,
  maxLevel?: MaxLevel,
): Promise<Suggestion[]> => {
  const name = townNameOf(rest);
  if (name === "") return [];
  const rows = (await Promise.all(keysOf(name).map(deps.townNames))).flat();
  const key = prefixKey(name);
  const lgCodes = new Set(
    rows
      .filter((row) => {
        const n = prefixKey(row.name);
        // 書きかけの漢数字は変換すると頭が変わるので、変換前の名前とも照合する
        return key.startsWith(n) || n.startsWith(key) || row.name.startsWith(name);
      })
      .map((row) => row.lg_code),
  );
  const found = cities
    .filter((c) => lgCodes.has(c.lgCode))
    .sort(byPopulation)
    .slice(0, limit);
  // 市区町村までの候補でよければ、町字の表は読まない
  if (maxLevel === "pref" || maxLevel === "city") return found.map(citySuggestion);
  const plans = await Promise.all(found.map((c) => inCityPlan(deps, c, rest, limit, maxLevel)));
  // 1 つの市区町村で埋まらないよう、市区町村から 1 つずつ順に取る。町字を先に、番地はその後に並べる
  const rounds = (lists: readonly Suggestion[][]) => {
    const longest = Math.max(0, ...lists.map((xs) => xs.length));
    return Array.from({ length: longest }, (_, i) => lists.flatMap((xs) => xs[i] ?? [])).flat();
  };
  const towns = rounds(plans.map((p) => p.towns));
  // 町字の候補で limit が埋まれば、番地は並ばないので読まない
  if (towns.length >= limit) return towns;
  return [...towns, ...rounds(await Promise.all(plans.map((p) => p.numbers())))];
};

/** 途中まで書いた住所の続きの候補を、都道府県・市区町村・町字・番地の順に limit 件まで返す */
export const autocomplete = async (
  deps: AutocompleteDeps,
  input: string,
  limit: number,
  maxLevel?: MaxLevel,
): Promise<Suggestion[]> => {
  const prefOf = new Map(deps.prefs.map((p) => [p.prefCode, p]));
  /** 都道府県までの候補でよければ、市区町村の候補を都道府県に置き換え、同じ都道府県は 1 つにする */
  const capped = (xs: Suggestion[]) => {
    if (maxLevel !== "pref") return xs.slice(0, limit);
    const codes = [...new Set(xs.map((x) => x.prefecture_code))];
    return codes
      .flatMap((c) => {
        const p = prefOf.get(c);
        return p ? [prefSuggestion(p)] : [];
      })
      .slice(0, limit);
  };
  const q = normalizeInput(input);
  const prefHead = longestHead(deps.prefs, (p) => [p.prefName], q);
  const pref = prefHead?.items[0] ?? null;
  const rest = prefHead ? q.slice(prefHead.name.length) : q;
  const cities = deps.cities.filter((c) => !pref || c.prefCode === pref.prefCode);
  const cityHead = longestHead(cities, cityNames, rest);
  // 同じ名前の市区町村が複数あれば (都道府県を書かない府中市、郡を省いた同じ都道府県の町村)、市区町村を候補にする
  if (cityHead !== null && cityHead.items.length > 1)
    return capped(cityHead.items.sort(byPopulation).map(citySuggestion));
  const city = cityHead?.items[0] ?? null;
  // 政令市の市の名前 (横浜市) で止まっていれば、区を候補にする (町字は区が持つ)
  const designated =
    city !== null && !city.ward && cities.some((c) => c.ward && c.city === city.city);
  if (cityHead !== null && city !== null && !designated)
    return maxLevel === "pref" || maxLevel === "city"
      ? capped([citySuggestion(city)])
      : (await inCity(deps, city, rest.slice(cityHead.name.length), limit, maxLevel)).slice(
          0,
          limit,
        );
  const prefs = pref || q === "" ? [] : deps.prefs.filter((p) => p.prefName.startsWith(q));
  const cityCandidates =
    pref || rest !== ""
      ? cities
          .filter((c) => cityNames(c).some((n) => n.startsWith(rest)))
          .filter((c) => !designated || c.ward)
          .sort(byPopulation)
      : [];
  const named = [...prefs.map(prefSuggestion), ...cityCandidates.map(citySuggestion)];
  // 候補が limit に足りなければ、書いたものを町名とみなして、市区町村名を補った候補で埋める
  if (named.length >= limit || designated || rest === "") return capped(named);
  return capped([...named, ...(await withoutCity(deps, cities, rest, limit, maxLevel))]);
};
