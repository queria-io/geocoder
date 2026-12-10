// The dataset names its tables and columns after the Queria vocabulary (GIF terms). The matching code reads rows in
// the shape of the Address Base Registry (lg_code, machiaza_id, prc_num1 and so on). This module is the one place that
// turns one into the other: callers ask for the internal columns, the Parquet is read by the dataset's column names,
// and each row comes back with the internal names and values.

/** Internal column → dataset column, where they differ */
const RENAMED: Readonly<Record<string, string>> = {
  lg_code: "local_government_code",
  machiaza_id: "street_address_id",
  machiaza_key: "street_address_code",
  pref_code: "prefecture_code",
  pref_name: "prefecture",
  county_name: "county",
  city_name: "city",
  ward_name: "ward",
  oaza_cho: "larger_section_town",
  koaza: "small_administrative_unit",
  machiaza_dist: "street_address_qualifier",
  rsdtdsp_count: "residence_count",
  rsdt_addr_partial: "has_land_numbers",
  post_code: "postal_code",
  numbering_id: "land_numbering_street_address_id",
  pref_name_roma: "prefecture_en",
  county_name_roma: "county_en",
  city_name_roma: "city_en",
  ward_name_roma: "ward_en",
  oaza_cho_roma: "larger_section_town_en",
  koaza_roma: "small_administrative_unit_en",
  blk_id: "block_id",
  rsdt_id: "residence_id",
  rsdt2_id: "residence_branch_id",
  prc_id: "land_id",
  blk_num: "block_number",
  key_code: "small_area_code",
  area_name: "name",
  area_code: "city_code",
  area_kind: "city_kind",
  current_lg_code: "current_local_government_code",
  lng: "longitude",
  lat: "latitude",
  num: "number",
  own_point: "has_own_point",
  kyoto_street: "is_kyoto_street",
  parcel_unique: "is_parcel_unique",
  one_pref: "is_single_prefecture",
};

/** Internal columns built from one dataset column: the part of a number joined with "-", or a flag */
const DERIVED: Readonly<Record<string, string>> = {
  rsdt_num: "residence_number",
  rsdt_num2: "residence_number",
  prc_num1: "land_number",
  prc_num2: "land_number",
  prc_num3: "land_number",
  rsdt_addr_flg: "displayed_address_flag",
};

/** Point types and sources in the dataset → the values the matching code uses */
const POINT_TYPE: Readonly<Record<string, string>> = {
  residence_number: "rsdt",
  block_number: "block",
  land_number: "parcel",
  parent_land_number: "parcel_parent",
  history: "history",
};
const SOURCE: Readonly<Record<string, string>> = {
  address_br: "abr",
  nlftp: "isj",
  estimated_parcels: "estimated",
  municipal_chiban: "chiban_map",
  municipal_chibanzu: "parcel_match",
};
/** Code systems in the dataset → the values the matching code uses */
const SYSTEM: Readonly<Record<string, string>> = { street_address: "machiaza" };

/** The dataset column for an internal column */
export const dataColumn = (internal: string): string =>
  DERIVED[internal] ?? RENAMED[internal] ?? internal;

/** The dataset columns to read for these internal columns */
export const dataColumns = (internal: readonly string[]): string[] => [
  ...new Set(internal.map(dataColumn)),
];

/** The nth part (from 0) of a number joined with "-". null when it has no such part */
const part = (v: unknown, n: number): string | null => {
  if (typeof v !== "string") return null;
  const p = v.split("-")[n];
  return p === undefined || p === "" ? null : p;
};

const PART: Readonly<Record<string, number>> = {
  rsdt_num: 0,
  rsdt_num2: 1,
  prc_num1: 0,
  prc_num2: 1,
  prc_num3: 2,
};

const mapped = (table: Readonly<Record<string, string>>, v: unknown): unknown =>
  typeof v === "string" ? (table[v] ?? v) : v;

const valueOf = (internal: string, row: Readonly<Record<string, unknown>>): unknown => {
  const v = row[dataColumn(internal)];
  if (internal in PART) return part(v, PART[internal] ?? 0);
  if (internal === "rsdt_addr_flg") return v === true ? "1" : v === false ? "0" : null;
  if (internal === "point_type") return mapped(POINT_TYPE, v);
  if (internal === "source") return mapped(SOURCE, v);
  if (internal === "system" || internal === "related_system") return mapped(SYSTEM, v);
  return v;
};

/** A row read by the dataset's column names, with the internal names and values */
export const toInternal = <T>(
  internal: readonly string[],
  row: Readonly<Record<string, unknown>>,
): T => Object.fromEntries(internal.map((c) => [c, valueOf(c, row)])) as T;

/** Code systems the matching code uses → the dataset's (the file paths carry the system) */
export const dataSystem = (internal: string): string =>
  Object.entries(SYSTEM).find(([, v]) => v === internal)?.[0] ?? internal;
