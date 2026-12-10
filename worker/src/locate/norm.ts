// 照合の正規化。索引の名前・番号 (match_area・match_number・町字の表) と住所の両方に同じ関数を当てる。
// 表記の違い (全角・半角、漢数字、異体字、「丁目」「番地」などの区切り、「ノ」「ケ」などの省略できる字) を
// 1 つの形にそろえてから、文字列の一致で引く
const KANJI: Record<string, number> = Object.fromEntries(
  [..."〇一二三四五六七八九"].map((c, i) => [c, i]),
);
const UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };

// 異体字・旧字体・簡体字・部首の文字 → 通用字
const ITAI: Record<string, string> = {
  // 異体字
  舘: "館",
  﨑: "崎",
  嵜: "崎",
  嶋: "島",
  澤: "沢",
  邊: "辺",
  邉: "辺",
  齋: "斉",
  齊: "斉",
  槇: "槙",
  冨: "富",
  峯: "峰",
  埜: "野",
  曽: "曾",
  桧: "檜",
  藪: "薮",
  籠: "篭",
  瀧: "滝",
  廣: "広",
  國: "国",
  條: "条",
  龍: "竜",
  濱: "浜",
  頰: "頬",
  淺: "浅",
  鐵: "鉄",
  櫻: "桜",
  髙: "高",
  德: "徳",
  惠: "恵",
  渕: "淵",
  黑: "黒",
  靜: "静",
  眞: "真",
  埓: "埒",
  爼: "俎",
  雞: "鶏",
  萊: "莱",
  廐: "厩",
  廏: "厩",
  薭: "稗",
  萓: "萱",
  皷: "鼓",
  鶯: "鴬",
  巖: "巌",
  餠: "餅",
  靹: "鞆",
  // 旧字体
  來: "来",
  與: "与",
  豐: "豊",
  縣: "県",
  區: "区",
  驛: "駅",
  舊: "旧",
  鹽: "塩",
  寶: "宝",
  澁: "渋",
  榮: "栄",
  藏: "蔵",
  假: "仮",
  彌: "弥",
  佛: "仏",
  // 簡体字
  滨: "浜",
  // 部首の文字 (NFKC で今の字にならない)
  "⺒": "巳",
};
const ITAI_CHARS = new RegExp(`[${Object.keys(ITAI).join("")}]`, "g");

/** 漢数字の並びを算用数字に。位取り (「二〇」) と単位 (「二十」) の両方を読む */
const kanjiNumber = (s: string): string => {
  const { total, cur } = [...s].reduce(
    (acc, ch) =>
      ch in KANJI
        ? { total: acc.total, cur: acc.cur * 10 + KANJI[ch] }
        : { total: acc.total + (acc.cur || 1) * UNIT[ch], cur: 0 },
    { total: 0, cur: 0 },
  );
  return String(total + cur);
};

const KANJI_RUN = /[〇一二三四五六七八九十百千]+/g;

/** Folds variant, old-form, simplified and radical kanji into the common form */
export const foldVariants = (s: string): string => s.replace(ITAI_CHARS, (c) => ITAI[c]);

/** Turns every run of kanji numerals into Arabic digits */
export const kanjiNumerals = (s: string): string => s.replace(KANJI_RUN, kanjiNumber);
// 「=」も区切りとして読む。「=」は丁目の印 (CHOME) に使うので、住所に書かれた「=」「＝」を印として読まない
const DASH = /[-‐‑–—―−ー－ｰ﹣=]/g;
const SEP_AFTER_DIGIT =
  /(?<=[0-9甲乙丙丁])(丁目|丁|番地の|番地|番の|番|号|の|地割|街区|区|字|町目)/g;
const OPTIONAL = /(?<=[一-鿿々〆])[ノのケヶヵガがツッ之](?=[一-鿿々〆])/g;

/**
 * 住所の「丁目」の印。照合の前に住所の残りだけ norm(…, true) で「丁目」「町目」をこの字にし、区域の名前は「-」として引く。
 * 番号を読むときに、丁目として書かれた数字を地番として読まないために使う
 */
export const CHOME = "=";
const CHOME_AFTER_DIGIT = /(?<=[0-9])(丁目|町目)/g;
const AROUND_CHOME = /-*=-*/g;

export const norm = (s: string | null | undefined, markChome = false): string => {
  if (!s) return "";
  const t = s
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(ITAI_CHARS, (c) => ITAI[c])
    .replace(/[ヶヵ]/g, "ケ")
    // 数字の間のカタカナの長音は「-」と読む (「1ー2」)
    .replace(/(?<=[0-9〇一二三四五六七八九十])[ーｰ](?=[0-9〇一二三四五六七八九十])/g, "-")
    // 漢数字の間の「の」「ノ」も区切り (「三の五」は 3-5)。省略できる字として落とすと 35 になる
    .replace(/(?<=[〇一二三四五六七八九十百千])[のノ之](?=[〇一二三四五六七八九十百千])/g, "-")
    .replace(OPTIONAL, "")
    .replace(KANJI_RUN, kanjiNumber)
    .replace(/大字|小字/g, "")
    .replace(/(?<![0-9甲乙丙丁])字/g, "")
    .replace(/第(?=[0-9])/g, "")
    .replace(DASH, "-");
  return (markChome ? t.replace(CHOME_AFTER_DIGIT, CHOME) : t)
    .replace(SEP_AFTER_DIGIT, "-")
    .replace(/-+/g, "-")
    .replace(AROUND_CHOME, CHOME);
};

/** 番号の部分 (「12」「3」「4」) を「12-3-4」の形に。空の部分は落とす */
export const numberKey = (parts: readonly (string | null | undefined)[]): string =>
  parts
    .filter((p): p is string => p !== null && p !== undefined && p !== "")
    .map((p) => norm(p).replace(/^-+|-+$/g, ""))
    .filter((p) => p !== "")
    .join("-");
