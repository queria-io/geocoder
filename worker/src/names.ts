// 名前の木 (read.ts) が読む索引の行と、名前をそろえる関数。町名の索引 (town_name)、旧市区町村名の索引 (former_city)、
// 浜松市の旧区名
import { kanjiNumerals, OPTIONAL_LETTERS, variantsOf } from "./locate/norm";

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

/** 1〜99 の算用数字を漢数字にする (「北10条」→「北十条」) */
const inKanji = (s: string): string =>
  s.replace(/[0-9]+/g, (d) => {
    const n = Number(d);
    if (n < 1 || n > 99) return d;
    const [tens, ones] = [Math.floor(n / 10), n % 10];
    return (tens > 1 ? KANJI[tens] : "") + (tens > 0 ? "十" : "") + (ones > 0 ? KANJI[ones] : "");
  });

/** 省ける字を、索引と同じ形にそろえたもの */
const OPTIONAL = [...new Set(townNameOf(OPTIONAL_LETTERS))];
const HAN = /\p{Script=Han}/u;

/**
 * 町名の索引を引く、頭 2 文字の鍵。索引の鍵は出典の名前のままなので、照合の正規化 (locate/norm.ts) で同じになる
 * 書き方を並べる: 漢数字と算用数字 (「北10条」と「北十条」)、異体字、省ける字 (「丸ノ内」と「丸の内」)。
 * 1 文字の町名 (「栄3-20-29」の「栄」) の鍵として、頭の 1 文字も引く
 */
export const keysOf = (rest: string): string[] => {
  const keys = [rest, kanjiNumerals(rest), inKanji(rest)].flatMap((form) => {
    const [first = "", second = ""] = form;
    const seconds = HAN.test(first) && OPTIONAL.includes(second) ? OPTIONAL : variantsOf(second);
    return variantsOf(first).flatMap((a) => [a, ...seconds.map((b) => a + b)]);
  });
  return [...new Set(keys)];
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
