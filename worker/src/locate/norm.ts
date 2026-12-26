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
/** 常用漢字の旧字体。「旧字体と新字体」の 2 文字ずつを空白で区切る。区域・市区町村の名前に使われる字の全部 */
const OLD_FORMS = `
  乘乗 亂乱 亞亜 倂併 傳伝 兒児 兩両 剩剰 劍剣 勞労 勳勲 勵励 勸勧 卷巻 卽即 參参 單単 嚴厳 圍囲 圓円
  圖図 團団 增増 墮堕 壓圧 壤壌 壯壮 壹壱 壽寿 奧奥 奬奨 學学 寢寝 實実 寫写 寬寛 將将 專専 對対 屆届
  屬属 峽峡 嶽岳 巢巣 帶帯 廢廃 廳庁 彈弾 徑径 從従 徵徴 恆恒 惡悪 應応 懷懐 戀恋 戰戦 戾戻 拂払 拔抜
  拜拝 挾挟 揭掲 搖揺 擇択 擊撃 擔担 據拠 擧挙 攝摂 收収 效効 敕勅 數数 斷断 晚晩 晝昼 曆暦 曉暁 會会
  棧桟 槪概 樂楽 樓楼 樞枢 樣様 橫横 檢検 權権 歡歓 步歩 歷歴 歸帰 殘残 殼殻 每毎 氣気 涉渉 淚涙 淨浄
  渴渇 溪渓 溫温 滯滞 滿満 潛潜 濕湿 濟済 瀨瀬 灣湾 燈灯 燒焼 營営 爐炉 爲為 狀状 獨独 獵猟 獻献 瓣弁
  甁瓶 畫画 當当 疊畳 癡痴 發発 盜盗 盡尽 硏研 碎砕 祕秘 禪禅 禮礼 稱称 稻稲 穗穂 穩穏 竊窃 竝並 絲糸
  經経 綠緑 緖緒 緣縁 縱縦 總総 繩縄 繪絵 繼継 續続 缺欠 聲声 腦脳 膽胆 臟臓 臺台 艷艶 莖茎 萬万 薰薫
  藝芸 藥薬 處処 虛虚 號号 螢蛍 蟲虫 蠶蚕 蠻蛮 衞衛 裝装 襃褒 覺覚 覽覧 觀観 觸触 謠謡 證証 譯訳 譽誉
  讀読 變変 讓譲 豫予 貳弐 賣売 賴頼 踐践 輕軽 轉転 辨弁 辯弁 遲遅 郞郎 鄕郷 醉酔 醫医 釋釈 錄録 錢銭
  鎭鎮 鑄鋳 鑛鉱 關関 隨随 險険 隱隠 雙双 雜雑 霸覇 靈霊 顯顕 餘余 驗験 體体 髮髪 鷄鶏 麥麦 麵麺 黃黄
  點点 黨党 齒歯 龜亀
`;

/**
 * 旧字体のほかの異体字。「異体字と通用字」の 2 文字ずつを空白で区切る。
 * 同じ市区町村に、そろえると名前が同じになる別の場所がある字は入れない
 */
const VARIANT_FORMS = `
  鯵鰺 濤涛 阪坂 凾函 蠣蛎 麴麹 禰祢 瀦潴 栁柳 剝剥 迴廻 檮梼 蟬蝉 塲場 鋪舗 舖舗 禱祷 寳宝 庵菴 䉤薮
  籔薮 吞呑 碕崎 𥔎崎 㟢崎 諌諫 竈釜 竃釜 𥧄釜 䆴釜 釡釜 靱靭 鍜鍛 𠮷吉 壷壺 麸麩 驒騨 搔掻 囊嚢 枡桝
  杤栃 剱剣 釼剣 劔剣 劒剣 州洲 苅刈 斎斉 繫繋 荢苧 簑蓑 簔蓑 䑓台 儘侭 籏旗 閒間 莵菟 裡裏 櫨枦 鷆鷏
  頸頚 屛屏 冝宜 𦚰脇 廹迫 蘆芦 蔣蒋 邇迩 瘦痩 莊庄 荘庄 冲沖 濵浜 隂陰 嶌島 棲栖 栢柏 鴈雁 盃杯 狹狭
`;

/**
 * 形が似ていて書き間違えやすい字。「間違えやすい字と、そろえる先の字」の 2 文字ずつを空白で区切る。
 * 「鍛治町」（鍛冶町）、「祗園町」（祇園町）、「高輸」（高輪）など、公的データの住所に実際にある誤字だけを入れる。
 * 「荻」と「萩」、「磐」と「盤」のように、そろえると別の市区町村と同じ名前になる字は入れない
 */
const MISTAKEN_FORMS = `
  冶治 祗祇 曰日 釆采 輸輪 掘堀 壇檀 網綱 管菅 礒磯 孑子 埆埇 環還 挟狭 挾狭 己巳 已巳
`;

const FOLDS: ReadonlyMap<string, string> = new Map([
  ...Object.entries(ITAI),
  ...`${OLD_FORMS} ${VARIANT_FORMS} ${MISTAKEN_FORMS}`
    .trim()
    .split(/\s+/)
    .map((pair): [string, string] => {
      const [from = "", to = ""] = pair;
      return [from, to];
    }),
]);
const FOLD_CHARS = new RegExp(`[${[...FOLDS.keys()].join("")}]`, "gu");

/** Folds variant, old-form, simplified, radical and commonly mistaken kanji into the common form */
export const foldVariants = (s: string): string => s.replace(FOLD_CHARS, (c) => FOLDS.get(c) ?? c);

/** The characters foldVariants turns into the same character as c, and c itself */
export const variantsOf = (c: string): string[] => {
  const common = foldVariants(c);
  return [
    ...new Set([c, common, ...[...FOLDS].flatMap(([from, to]) => (to === common ? [from] : []))]),
  ];
};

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

const NUMERAL = /[0-9〇一二三四五六七八九十百千]/;

/**
 * Removes spaces, but keeps one between two numbers: "1-3 5階" is the number 1-3 and the floor 5, not 1-35.
 * Reading a number stops at the space
 */
export const dropSpaces = (s: string): string =>
  s
    .trim()
    .replace(/\s+/g, (space: string, at: number, all: string) =>
      NUMERAL.test(all[at - 1]) && NUMERAL.test(all[at + space.length]) ? " " : "",
    );

/** Turns every run of kanji numerals into Arabic digits */
export const kanjiNumerals = (s: string): string => s.replace(KANJI_RUN, kanjiNumber);
// 番号の間の「ノ」「之」は「の」と同じ区切り (「12番地ノ3」)
const NO_BETWEEN_NUMBERS = /(?<=[0-9](?:番地?)?)[ノ之](?=[0-9])/g;
// 「=」も区切りとして読む。「=」は丁目の印 (CHOME) に使うので、住所に書かれた「=」「＝」を印として読まない
const DASH = /[-‐‑‒–—―−─━ー－ｰ﹣=]/g;
const SEP_AFTER_DIGIT =
  /(?<=[0-9甲乙丙丁])(丁目|丁|番地の|番地|番の|番|号|の|地割|街区|区|字|町目)/g;
/** 漢字の間にあれば照合で省く字。町名の索引は「ヶ」「ヵ」を「ケ」にして持つ (names.ts) */
export const OPTIONAL_LETTERS = "ノのケヶヵガがツッ之";
const OPTIONAL = new RegExp(`(?<=[一-鿿々〆])[${OPTIONAL_LETTERS}](?=[一-鿿々〆])`, "g");

/**
 * 住所の「丁目」の印。照合の前に住所の残りだけ norm(…, true) で「丁目」「町目」をこの字にし、区域の名前は「-」として引く。
 * 番号を読むときに、丁目として書かれた数字を地番として読まないために使う
 */
export const CHOME = "=";
const CHOME_AFTER_DIGIT = /(?<=[0-9])(丁目|町目)/g;
const AROUND_CHOME = /-*=-*/g;

/**
 * norm で変わりうる字。漢字・かな・「/」のうち、下の置き換えのどれにも掛からない字だけの名前は、調べずにそのまま返す
 * (地名の多くがこれに当たる)。置き換えの規則を足すときは、掛かる字をここにも足す
 */
const MAY_CHANGE = new RegExp(
  `[^/一-鿿ぁ-んァ-ン]|[〇一二三四五六七八九十百千甲乙丙丁字${OPTIONAL_LETTERS}${[...FOLDS.keys()].join("")}]`,
  "u",
);

export const norm = (s: string | null | undefined, markChome = false): string => {
  if (!s) return "";
  if (!MAY_CHANGE.test(s)) return s;
  const t = foldVariants(dropSpaces(s.normalize("NFKC")))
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
    .replace(NO_BETWEEN_NUMBERS, "の")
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
