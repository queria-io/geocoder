// 照合の答えの型と、答えを組み立てる小さな関数。項目名と段の値は abr-geocoder の答えの形にそろえる
import type { EvidenceMatched, EvidencePoint, Step } from "./evidence";

export type MatchLevel =
  | "unknown"
  | "pref"
  | "city"
  | "machiaza"
  | "machiaza_detail"
  | "rsdtdsp_blk"
  | "rsdtdsp_rsdt"
  | "parcel";

export type Str = string | null;

export type IDs = {
  lg_code: Str;
  machiaza_id: Str;
  rsdt_addr_flg: Str;
  blk_id: Str;
  rsdt_id: Str;
  rsdt2_id: Str;
  prc_id: Str;
};

export type StructuredAddress = {
  pref: Str;
  county: Str;
  city: Str;
  ward: Str;
  kyoto_st: Str;
  oaza_cho: Str;
  chome: Str;
  koaza: Str;
  machiaza_dist: Str;
  blk_num: Str;
  rsdt_num: Str;
  rsdt_num2: Str;
  prc_num1: Str;
  prc_num2: Str;
  prc_num3: Str;
};

export type MachiazaData = { hasChome: boolean; parcelCount: number; rsdtdspCount: number };

export type MatchedResult = {
  matched_address: string;
  /** null は残りが無いこと */
  unmatched_address: string[] | null;
  match_level: MatchLevel;
  score: number;
  ids: IDs;
  structured_address: StructuredAddress;
  coordinates: [number, number] | null;
  /**
   * 座標を取った点の段。番号まで当たったのにその点に座標が無く、町字の代表点で
   * 埋めたときだけ入れる。無ければ match_level と同じ段の点
   */
  coordinate_level?: CoordinateLevel;
  /** 座標を取った点の出典 (match_number の source)。照合の索引の番号の点で埋めたときだけ入れる */
  coordinate_source?: string | null;
  /**
   * 市区町村名の無い住所で、同じ町名で当たった市区町村の数。2 以上なら市区町村を
   * 推定しており、候補を人口の多い順に並べて返す
   */
  candidates?: number;
  /** 照合で使った段 (include=evidence) */
  steps?: Step[];
  /** 座標を取った点の出典と行の鍵 (include=evidence)。照合の索引で座標を引いたときだけ入れる */
  evidence_point?: EvidencePoint | null;
  /** 住所のどこをどの区域・番号に照合したか (include=evidence) */
  evidence_matched?: EvidenceMatched;
  machiaza: MachiazaData;
};

/** 座標を取った点の段。parcel_parent は国交省の位置参照情報の地番の親番の点 */
export type CoordinateLevel = MatchLevel | "parcel_parent";

export const emptyIDs = (): IDs => ({
  lg_code: null,
  machiaza_id: null,
  rsdt_addr_flg: null,
  blk_id: null,
  rsdt_id: null,
  rsdt2_id: null,
  prc_id: null,
});

export const emptySA = (): StructuredAddress => ({
  pref: null,
  county: null,
  city: null,
  ward: null,
  kyoto_st: null,
  oaza_cho: null,
  chome: null,
  koaza: null,
  machiaza_dist: null,
  blk_num: null,
  rsdt_num: null,
  rsdt_num2: null,
  prc_num1: null,
  prc_num2: null,
  prc_num3: null,
});

export const emptyMachiaza = (): MachiazaData => ({
  hasChome: false,
  parcelCount: 0,
  rsdtdspCount: 0,
});

/** 町字 ID (7 桁) の下 3 桁が 000 なら、大字・町そのもの (丁目・小字を持たない区域) */
export const isBaseMachiazaId = (id: string): boolean => id.length !== 7 || id.endsWith("000");

/**
 * 表記に使う部分の順と、前の部分とのつなぎ。"auto" は数字で終わる部分と数字で始まる部分が並ぶときだけハイフン、
 * "-" は常にハイフン、"after-block" は街区符号があればハイフンで、無ければ "auto" と同じ
 */
const ADDRESS_PARTS: readonly [keyof StructuredAddress, "auto" | "-" | "after-block"][] = [
  ["pref", "auto"],
  ["county", "auto"],
  ["city", "auto"],
  ["ward", "auto"],
  ["kyoto_st", "auto"],
  ["oaza_cho", "auto"],
  ["chome", "auto"],
  ["koaza", "auto"],
  ["blk_num", "auto"],
  ["rsdt_num", "after-block"],
  ["rsdt_num2", "-"],
  ["prc_num1", "auto"],
  ["prc_num2", "-"],
  ["prc_num3", "-"],
];

const isDigit = (c: string | undefined): boolean => c !== undefined && /^[0-9]$/.test(c);

/** 区切った住所を 1 つの表記にする */
export function formatAddress(sa: StructuredAddress): string {
  let out = "";
  for (const [key, join] of ADDRESS_PARTS) {
    const value = sa[key];
    if (value === null || value === "") continue;
    const always =
      join === "-" || (join === "after-block" && sa.blk_num !== null && sa.blk_num !== "");
    const hyphen = out !== "" && (always || (isDigit(out.at(-1)) && isDigit(value[0])));
    out += (hyphen ? "-" : "") + value;
  }
  return out;
}

/** 当たった ID のうち一番細かいものから段を決める */
export function matchLevelOf(ids: IDs): MatchLevel {
  if (ids.prc_id !== null) return "parcel";
  if (ids.rsdt_id !== null) return "rsdtdsp_rsdt";
  if (ids.blk_id !== null) return "rsdtdsp_blk";
  if (ids.machiaza_id !== null) {
    return isBaseMachiazaId(ids.machiaza_id) ? "machiaza" : "machiaza_detail";
  }
  if (ids.lg_code === null) return "unknown";
  return ids.lg_code.slice(2, 5) === "000" ? "pref" : "city";
}

/** 段の細かさ。大きいほど細かい (住居表示の号が一番細かく、地番は街区より粗い扱い) */
const LEVEL_RANK: readonly MatchLevel[] = [
  "unknown",
  "pref",
  "city",
  "machiaza",
  "machiaza_detail",
  "parcel",
  "rsdtdsp_blk",
  "rsdtdsp_rsdt",
];

export const levelRank = (level: MatchLevel): number => LEVEL_RANK.indexOf(level);
