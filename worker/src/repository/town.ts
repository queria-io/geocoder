// geocoder の town・city・pref の表 (直下の models/main/mart) の行を、当て方が読む形にする
import type { CityRow, PrefRow } from "./types";
import type { Roma } from "../english";
import type { BasicResult } from "./types";

export type TownRow = {
  lg_code: string;
  machiaza_id: string;
  pref_name: string;
  county_name: string | null;
  city_name: string;
  ward_name: string | null;
  oaza_cho: string | null;
  chome: string | null;
  koaza: string | null;
  kyoto_street: boolean;
  machiaza_dist: string | null;
  has_chome: boolean;
  rsdtdsp_count: number;
  /** 地番の表を足す前の表には無い */
  parcel_count?: number;
  rsdt_addr_flg: string;
  rsdt_addr_partial: boolean;
  /** 郵便番号の列を足す前の表には無い */
  post_code?: string | null;
  /** 地番の区域の列を足す前の表には無い */
  numbering_id?: string | null;
  parcel_unique?: boolean | null;
  lng?: number | null;
  lat?: number | null;
} & RomaColumns;

/** Romaji columns. Tables built before they were added lack them */
type RomaColumns = {
  pref_name_roma?: string | null;
  county_name_roma?: string | null;
  city_name_roma?: string | null;
  ward_name_roma?: string | null;
  oaza_cho_roma?: string | null;
  chome_number?: string | null;
  koaza_roma?: string | null;
};

const romaOf = (r: RomaColumns): Roma => ({
  pref: r.pref_name_roma ?? null,
  county: r.county_name_roma ?? null,
  city: r.city_name_roma ?? null,
  ward: r.ward_name_roma ?? null,
  oaza_cho: r.oaza_cho_roma ?? null,
  chome: r.chome_number ?? null,
  koaza: r.koaza_roma ?? null,
});

export const TOWN_COLUMNS = [
  "lg_code",
  "machiaza_id",
  "pref_name",
  "county_name",
  "city_name",
  "ward_name",
  "oaza_cho",
  "chome",
  "koaza",
  "kyoto_street",
  "machiaza_dist",
  "has_chome",
  "rsdtdsp_count",
  "parcel_count",
  "rsdt_addr_flg",
  "rsdt_addr_partial",
  "post_code",
  "numbering_id",
  "parcel_unique",
  "lng",
  "lat",
  "pref_name_roma",
  "county_name_roma",
  "city_name_roma",
  "ward_name_roma",
  "oaza_cho_roma",
  "chome_number",
  "koaza_roma",
];

export const CITY_COLUMNS = [
  "lg_code",
  "pref_code",
  "pref_name",
  "county_name",
  "city_name",
  "ward_name",
  "lng",
  "lat",
  "population",
  "pref_name_roma",
  "county_name_roma",
  "city_name_roma",
  "ward_name_roma",
];

export const PREF_COLUMNS = ["lg_code", "pref_code", "pref_name", "lng", "lat", "pref_name_roma"];

export type CityTableRow = {
  lg_code: string;
  pref_code: string;
  pref_name: string;
  county_name: string | null;
  city_name: string;
  ward_name: string | null;
  lng?: number | null;
  lat?: number | null;
  population?: number | bigint | null;
} & RomaColumns;

export type PrefTableRow = {
  lg_code: string;
  pref_code: string;
  pref_name: string;
  lng: number | null;
  lat: number | null;
} & RomaColumns;

/** 町字 1 行を照合の町字の行 (BasicResult) に。京都の通り名は koaza から kyoto_st へ移す */
export const toBasic = (t: TownRow): BasicResult => {
  const kyotoSt = t.kyoto_street ? t.koaza : null;
  const koaza = t.kyoto_street ? null : t.koaza;
  return {
    lgCode: t.lg_code,
    machiazaId: t.machiaza_id,
    // 一部だけ住居表示の町字は、住居表示と地番のどちらか決まらない (印を null にする)
    rsdtAddrFlg: t.rsdt_addr_partial ? null : t.rsdt_addr_flg,
    pref: t.pref_name,
    county: t.county_name,
    city: t.city_name,
    ward: t.ward_name,
    kyotoSt,
    oazaCho: t.oaza_cho,
    chome: t.chome,
    koaza,
    machiazaDist: t.machiaza_dist,
    hasChome: t.has_chome,
    parcelCount: Number(t.parcel_count ?? 0),
    rsdtdspCount: Number(t.rsdtdsp_count ?? 0),
    postCode: t.post_code ?? null,
    numberingId: t.numbering_id ?? null,
    parcelUnique: t.parcel_unique ?? false,
    lon: t.lng ?? null,
    lat: t.lat ?? null,
    // In a Kyoto street row, koaza is the street name, not a koaza with romaji
    roma: { ...romaOf(t), koaza: t.kyoto_street ? null : (t.koaza_roma ?? null) },
  };
};

export const toCity = (c: CityTableRow): CityRow => ({
  lgCode: c.lg_code,
  prefCode: c.pref_code,
  pref: c.pref_name,
  county: c.county_name,
  city: c.city_name,
  ward: c.ward_name,
  lon: c.lng ?? null,
  lat: c.lat ?? null,
  population: c.population == null ? null : Number(c.population),
  roma: romaOf(c),
});

export const toPref = (p: PrefTableRow): PrefRow => ({
  lgCode: p.lg_code,
  prefCode: p.pref_code,
  prefName: p.pref_name,
  lon: p.lng ?? null,
  lat: p.lat ?? null,
  roma: romaOf(p),
});
