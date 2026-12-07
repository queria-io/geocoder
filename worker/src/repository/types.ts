// 町字・市区町村・都道府県の行の型と、答えの形への変換
import {
  DetermineMatchLevel,
  emptyIDs,
  emptyMachiaza,
  emptySA,
  FormatAddress,
  type IDs,
  type MachiazaData,
  type MatchedResult,
  type Str,
  type StructuredAddress,
} from "../model/model";
import type { Roma } from "../english";

/** 町字の 1 行。normalizedAddress は 郡・市区町村・区・通り名・大字町・丁目・小字 を TextForDB に通したもの */
export type BasicResult = {
  normalizedAddress: string;
  lgCode: string;
  machiazaId: string;
  rsdtAddrFlg: Str;
  pref: string;
  county: Str;
  city: string;
  ward: Str;
  kyotoSt: Str;
  oazaCho: Str;
  chome: Str;
  koaza: Str;
  machiazaDist: Str;
  hasChome: boolean;
  parcelCount: number;
  rsdtdspCount: number;
  /** 町字の郵便番号。上流には無い */
  postCode?: string | null;
  /** 地番が振られた区域の町字 ID と、その区域で地番が一意か。上流には無い */
  numberingId?: string | null;
  parcelUnique?: boolean;
  lon: number | null;
  lat: number | null;
  /** Romaji of the names. Not in upstream */
  roma?: Roma;
};

export type CityResult = {
  lgCode: string;
  pref: string;
  county: Str;
  city: string;
  ward: Str;
  lon: number | null;
  lat: number | null;
  /** 国勢調査の人口。市区町村名の無い住所で候補を並べる順に使う。上流には無い */
  population?: number | null;
  /** Romaji of the names. Not in upstream */
  roma?: Roma;
};

export type PrefectureResult = { lgCode: string; prefName: string; roma?: Roma };

/** 市区町村の行 */
export type CityRow = CityResult & { prefCode: string; normalizedAddress: string };
/** 都道府県の行。代表点は都道府県だけ当たった答えに付ける */
export type PrefRow = PrefectureResult & {
  prefCode: string;
  lon: number | null;
  lat: number | null;
};

const coords = (lon: number | null, lat: number | null): [number, number] | null =>
  lon !== null && lat !== null ? [lon, lat] : null;

const basicSA = (br: BasicResult): StructuredAddress => ({
  ...emptySA(),
  pref: br.pref,
  county: br.county,
  city: br.city,
  ward: br.ward,
  kyoto_st: br.kyotoSt,
  oaza_cho: br.oazaCho,
  chome: br.chome,
  koaza: br.koaza,
  machiaza_dist: br.machiazaDist,
});

export const BuildIDs = (lgCode: string, machiazaId: string, rsdtAddrFlg: Str): IDs => ({
  ...emptyIDs(),
  rsdt_addr_flg: rsdtAddrFlg,
  lg_code: lgCode.length === 6 ? lgCode : null,
  machiaza_id: machiazaId.length === 7 ? machiazaId : null,
});

const basicMachiaza = (br: BasicResult): MachiazaData => ({
  ...emptyMachiaza(),
  hasChome: br.hasChome,
  parcelCount: br.parcelCount,
  rsdtdspCount: br.rsdtdspCount,
});

export const BasicResultToPartialNormalized = (br: BasicResult): MatchedResult => ({
  matched_address: "",
  unmatched_address: null,
  match_level: "unknown",
  score: 0,
  ids: BuildIDs(br.lgCode, br.machiazaId, br.rsdtAddrFlg),
  structured_address: basicSA(br),
  coordinates: coords(br.lon, br.lat),
  machiaza: basicMachiaza(br),
});

export const BasicResultToNormalized = (br: BasicResult): MatchedResult => {
  const r = BasicResultToPartialNormalized(br);
  return {
    ...r,
    matched_address: FormatAddress(r.structured_address),
    match_level: DetermineMatchLevel(r.ids),
    score: 1,
  };
};
