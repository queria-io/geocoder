// Public names of the API. The matching code keeps the names of the tables it reads; the answers use the
// names of the Queria vocabulary (https://github.com/queria-io/vocabulary), which follows the Government
// Interoperability Framework (GIF) of the Digital Agency. format=geojson keeps the abr-geocoder names.
import type { CoordinateLevel, IDs, MatchLevel, StructuredAddress } from "./address";
import { isBaseMachiazaId } from "./address";
import type { CodeAnswer, Related, System } from "./codes";
import type { CityHistoryAnswer } from "./city_history";
import { addressIn, type Language } from "./english";
import type { EvidencePoint } from "./evidence";
import type { Nearby } from "./nearby";
import type { Level as SuggestionLevel, MaxLevel, Suggestion } from "./autocomplete";

const joinNumbers = (...parts: (string | null)[]): string | null => {
  const present = parts.filter((p): p is string => p !== null && p !== "");
  return present.length === 0 ? null : present.join("-");
};

const concat = (...parts: (string | null)[]): string | null => {
  const s = parts.map((p) => p ?? "").join("");
  return s === "" ? null : s;
};

/** 住所の区切り。番号は区切りごとに「-」でつないだ 1 つの文字列 */
export const publicStructuredAddress = (sa: StructuredAddress) => {
  const residence = joinNumbers(sa.rsdt_num, sa.rsdt_num2);
  const land = joinNumbers(sa.prc_num1, sa.prc_num2, sa.prc_num3);
  return {
    prefecture: sa.pref,
    county: sa.county,
    city: sa.city,
    ward: sa.ward,
    kyoto_street: sa.kyoto_st,
    street_address: concat(sa.oaza_cho, sa.chome, sa.koaza),
    larger_section_town: sa.oaza_cho,
    chome: sa.chome,
    small_administrative_unit: sa.koaza,
    street_address_qualifier: sa.machiaza_dist,
    city_block: land ?? joinNumbers(sa.blk_num, residence),
    block_number: sa.blk_num,
    residence_number: residence,
    land_number: land,
  };
};
export type PublicStructuredAddress = ReturnType<typeof publicStructuredAddress>;

const flag = (v: string | null): boolean | null => (v === "1" ? true : v === "0" ? false : null);

/** 当たった行の ID。street_address_code は local_government_code と street_address_id をつないだ 13 桁 */
export const publicIds = (ids: IDs) => ({
  local_government_code: ids.lg_code,
  street_address_id: ids.machiaza_id,
  street_address_code:
    ids.lg_code !== null && ids.machiaza_id !== null ? ids.lg_code + ids.machiaza_id : null,
  displayed_address_flag: flag(ids.rsdt_addr_flg),
  block_id: ids.blk_id,
  residence_id: ids.rsdt_id,
  residence_branch_id: ids.rsdt2_id,
  land_id: ids.prc_id,
});

export const PUBLIC_LEVELS = [
  "prefecture",
  "city",
  "larger_section_town",
  "chome",
  "small_administrative_unit",
  "block_number",
  "residence_number",
  "land_number",
] as const;
export type PublicLevel = (typeof PUBLIC_LEVELS)[number];
export const PUBLIC_COORDINATE_LEVELS = [...PUBLIC_LEVELS, "parent_land_number"] as const;
export type PublicCoordinateLevel = (typeof PUBLIC_COORDINATE_LEVELS)[number];

/** 町字まで当たったとき、どの区切りまで当たったか。町字 ID が大字・町そのものなら大字・町、小字があれば小字、なければ丁目 */
const townLevel = (sa: StructuredAddress, machiazaId: string | null): PublicLevel =>
  machiazaId === null || isBaseMachiazaId(machiazaId)
    ? "larger_section_town"
    : sa.koaza !== null && sa.koaza !== ""
      ? "small_administrative_unit"
      : sa.chome !== null && sa.chome !== ""
        ? "chome"
        : "larger_section_town";

/** 照合の段を外の値に。unknown は答えに出ないので null */
export const publicLevel = (
  level: MatchLevel,
  sa: StructuredAddress,
  machiazaId: string | null,
): PublicLevel | null => {
  switch (level) {
    case "pref":
      return "prefecture";
    case "city":
      return "city";
    case "machiaza":
    case "machiaza_detail":
      return townLevel(sa, machiazaId);
    case "rsdtdsp_blk":
      return "block_number";
    case "rsdtdsp_rsdt":
      return "residence_number";
    case "parcel":
      return "land_number";
    case "unknown":
      return null;
  }
};

/** 座標の段を外の値に。町字に自前の点が無く、上の町字の点などを使ったとき (machiaza) は、小字まで当たっていても大字・町 */
export const publicCoordinateLevel = (
  level: CoordinateLevel | null,
  sa: StructuredAddress,
  machiazaId: string | null,
): PublicCoordinateLevel | null =>
  level === null
    ? null
    : level === "parcel_parent"
      ? "parent_land_number"
      : level === "machiaza"
        ? "larger_section_town"
        : publicLevel(level, sa, machiazaId);

const POINT_TYPES = {
  rsdt: "residence_number",
  block: "block_number",
  parcel: "land_number",
  parcel_parent: "parent_land_number",
  history: "history",
  machiaza: "street_address",
  machiaza_derived: "street_address_derived",
  city: "city",
  pref: "prefecture",
} as const satisfies Record<EvidencePoint["point_type"], string>;
export const PUBLIC_POINT_TYPES = Object.values(POINT_TYPES);

export const publicPoint = (p: EvidencePoint | null) =>
  p === null
    ? null
    : {
        dataset: p.dataset,
        point_type: POINT_TYPES[p.point_type],
        rank: p.rank,
        keys: {
          local_government_code: p.keys.lg_code,
          street_address_id: p.keys.machiaza_id,
          block_id: p.keys.blk_id,
          residence_id: p.keys.rsdt_id,
          residence_branch_id: p.keys.rsdt2_id,
          land_id: p.keys.prc_id,
          number: p.keys.number,
        },
      };

/** /v1/codes の体系。町字は street_address で受けて返し、表の値 (machiaza) は中だけで使う */
export const PUBLIC_SYSTEMS = [
  "street_address",
  "postal_code",
  "small_area",
  "city",
  "mesh_1km",
] as const;
export type PublicSystem = (typeof PUBLIC_SYSTEMS)[number];
export const PUBLIC_LINKED = ["street_address", "postal_code", "small_area", "mesh_1km"] as const;

const INTERNAL_SYSTEMS = {
  street_address: "machiaza",
  postal_code: "postal_code",
  small_area: "small_area",
  city: "city",
  mesh_1km: "mesh_1km",
} as const satisfies Record<PublicSystem, System>;

export const toInternalSystem = <S extends PublicSystem>(s: S): (typeof INTERNAL_SYSTEMS)[S] =>
  INTERNAL_SYSTEMS[s];

const PUBLIC_OF = {
  machiaza: "street_address",
  postal_code: "postal_code",
  small_area: "small_area",
  city: "city",
  mesh_1km: "mesh_1km",
} as const satisfies Record<System, PublicSystem>;

export const toPublicSystem = <S extends System>(s: S): (typeof PUBLIC_OF)[S] => PUBLIC_OF[s];

/** 逆引きの近くの住所 */
export const publicNearby = (n: Nearby, language: Language = "ja") => ({
  full_address: addressIn(language, n.matched_address, n.matched_address_en),
  match_level: publicLevel(n.match_level, n.structured_address, n.machiaza_id),
  latitude: n.lat,
  longitude: n.lng,
  distance: n.distance,
  street_address_id: n.machiaza_id,
});

const SUGGESTION_LEVELS = {
  pref: "prefecture",
  city: "city",
  machiaza: "street_address",
  block: "block_number",
  parcel: "land_number",
} as const satisfies Record<SuggestionLevel, string>;
export const PUBLIC_SUGGESTION_LEVELS = Object.values(SUGGESTION_LEVELS);

const MAX_LEVEL_OF = {
  prefecture: "pref",
  city: "city",
  street_address: "machiaza",
} as const satisfies Record<string, MaxLevel>;
export const PUBLIC_MAX_LEVELS = ["prefecture", "city", "street_address"] as const;
export const toInternalMaxLevel = (l: (typeof PUBLIC_MAX_LEVELS)[number]): MaxLevel =>
  MAX_LEVEL_OF[l];

/** 入力補助の候補 */
export const publicSuggestion = (s: Suggestion) => ({
  address: s.address,
  level: SUGGESTION_LEVELS[s.level],
  prefecture_code: s.prefecture_code,
  local_government_code: s.lg_code,
  street_address_id: s.machiaza_id,
  street_address_code: s.machiaza_code,
  number: s.number,
  postal_code: s.postal_code,
  latitude: s.lat,
  longitude: s.lng,
});

const publicRelated = (r: Related) => ({
  code: r.code,
  name: r.name,
  latitude: r.lat,
  longitude: r.lng,
  share: r.share,
});

const publicNamed = <T extends { lg_code: string; name: string }>({ lg_code, ...rest }: T) => ({
  local_government_code: lg_code,
  ...rest,
});

const publicHistory = (h: CityHistoryAnswer | null) =>
  h === null
    ? null
    : {
        valid_from: h.valid_from,
        valid_to: h.valid_to,
        current: h.current === null ? null : publicNamed(h.current),
        former: h.former.map(publicNamed),
      };

/** /v1/codes の答え */
export const publicCode = (c: CodeAnswer) => ({
  system: toPublicSystem(c.system),
  code: c.code,
  name: c.name,
  latitude: c.lat,
  longitude: c.lng,
  prefecture_code: c.prefecture_code,
  city_code: c.city_code,
  local_government_code: c.lg_code,
  related: {
    street_address: c.related.machiaza.map(publicRelated),
    postal_code: c.related.postal_code.map(publicRelated),
    small_area: c.related.small_area.map(publicRelated),
    mesh_1km: c.related.mesh_1km.map(publicRelated),
  },
  history: publicHistory(c.history),
});
