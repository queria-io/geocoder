// 名前の木 (read.ts) が読む索引の行と、名前をそろえる関数。町名の索引 (town_name)、旧市区町村名の索引 (former_city)、
// 浜松市の旧区名
/**
 * 町名の索引の 1 行 (町字ごとに 1 行)。name は頭の「大字」を外した大字・町の名前、name_key はその頭 2 文字
 * (1 文字の町名はその 1 文字)。chome は丁目の番号、koaza は小字の名前 (頭の「字」を外す)、numbers はその町字にある
 * 番号 (街区符号・地番の本番) の一覧。chome・koaza・numbers は索引を作り直す前の表には無い
 */
export type TownNameRow = {
  name_key: string;
  name: string;
  lg_code: string;
  chome?: number | null;
  koaza?: string | null;
  numbers?: readonly number[] | null;
};
export const TOWN_NAME_COLUMNS = ["name_key", "name", "lg_code", "chome", "koaza", "numbers"];

/**
 * limit の上限 (src/index.ts の limit と同じ)。市区町村名の無い住所も、この数の市区町村まで照合する
 */
export const MAX_LIMIT = 10;

/** 索引と同じ形にそろえる。全角の英数字・空白を直し、頭の「大字」を外し、「ヶ」を「ケ」にする */
export const townNameOf = (s: string): string =>
  s
    .normalize("NFKC")
    .replace(/\s/g, "")
    .replace(/^大字/, "")
    .replace(/[ヶヵ]/g, "ケ");

const KANJI = "〇一二三四五六七八九";

/** 「十七」→ 17 (1〜99)。それ以外は undefined */
const kanjiNumber = (k: string): number | undefined => {
  const m = /^([一二三四五六七八九]?)(十?)([一二三四五六七八九]?)$/.exec(k);
  if (m === null || k === "") return undefined;
  const [, tens, ten, ones] = m;
  if (ten === "") return k.length === 1 ? KANJI.indexOf(k) : undefined;
  const t = ten === "" ? 0 : tens === "" ? 1 : KANJI.indexOf(tens);
  return t * 10 + (ones === "" ? 0 : KANJI.indexOf(ones));
};

/** 町名の中の「八条」「十七丁目」の数字を算用数字にする。住所は「8条」と書くことが多い */
export const numeralsOf = (s: string): string =>
  s.replace(/[一二三四五六七八九十]{1,3}(?=条|丁|線|地割)/g, (k) => String(kanjiNumber(k) ?? k));

/**
 * 頭 2 文字の索引の鍵。住所が「北1条」なら、表の「北一条」の鍵「北一」も引く。
 * 1 文字の町名 (「栄3-20-29」の「栄」) の鍵として、頭の 1 文字も引く
 */
export const keysOf = (rest: string): string[] => {
  const key = rest.slice(0, 2);
  const kanji = key.replace(/[0-9]/g, (d) => KANJI[Number(d)]);
  return [...new Set([key, kanji, rest.slice(0, 1)])];
};

/** 索引の 1 行。name は旧市区町村名 (郡を付けた形と付けない形)、town_prefix は郡を除いた形 */
export type FormerCityRow = {
  name_key: string;
  name: string;
  town_prefix: string;
  pref_code: string;
  lg_code: string;
  share: number;
  one_pref?: boolean | null;
};
export const FORMER_CITY_COLUMNS = [
  "name_key",
  "name",
  "town_prefix",
  "pref_code",
  "lg_code",
  "share",
  "one_pref",
];

/** 市 + 旧区 → 範囲を引き継いだ今の区 (2024 年 1 月 1 日の浜松市の再編) */
export const RENAMED_WARDS: ReadonlyMap<string, readonly string[]> = new Map([
  ["浜松市中区", ["浜松市中央区"]],
  ["浜松市東区", ["浜松市中央区"]],
  ["浜松市西区", ["浜松市中央区"]],
  ["浜松市南区", ["浜松市中央区"]],
  ["浜松市北区", ["浜松市中央区", "浜松市浜名区"]],
  ["浜松市浜北区", ["浜松市浜名区"]],
]);
