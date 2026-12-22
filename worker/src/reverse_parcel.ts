// 座標 → 地番。市区町村の地番図の区画 (address.reverse_parcels) のうち、点を内側に含むものがちょうど 1 つなら、
// その区画に 1 対 1 で対応する登記所備付地図の筆の地番を返す。区画の範囲は、地番図のほかの区画と
// 公共座標の登記所備付地図の筆に重なるところを除いてある (models/main/mart/reverse_parcels.sql)。
// R2 や Worker に依らない純関数だけを置く

/** address.reverse_parcels の列 */
export const REVERSE_PARCEL_COLUMNS = [
  "larger_section_town",
  "chome",
  "small_administrative_unit",
  "land_number",
  "file",
  "fude_id",
  "official_source_url",
  "source_id",
  "source_row",
  "municipal_source_url",
  "geometry",
] as const;

export type ReverseParcelRow = Record<(typeof REVERSE_PARCEL_COLUMNS)[number], unknown>;

export type ReverseParcel = {
  land_number: string;
  larger_section_town: string | null;
  chome: string | null;
  /** 原典に無ければ null。null は小字が無いことを意味しない */
  small_administrative_unit: string | null;
  registry_map: { file: string; fude_id: string; url: string | null };
  municipal_map: { url: string | null };
};

type Ring = readonly (readonly [number, number])[];

const parse = (text: string): { type?: string; coordinates?: unknown } | null => {
  try {
    return JSON.parse(text) as { type?: string; coordinates?: unknown };
  } catch {
    return null;
  }
};

type Shape = { type?: string; coordinates?: unknown };

/**
 * GeoJSON の Polygon・MultiPolygon の輪。ほかの形や読めない値は空。
 * 列が Parquet の JSON 型なら読み込み側が解析済みのオブジェクトで渡し、文字列の列なら GeoJSON の文字列で渡る
 */
export const ringsOf = (geometry: unknown): Ring[] => {
  const g: Shape | null =
    typeof geometry === "string"
      ? parse(geometry)
      : typeof geometry === "object" && geometry !== null
        ? geometry
        : null;
  if (g === null) return [];
  if (g.type === "Polygon") return g.coordinates as Ring[];
  if (g.type === "MultiPolygon") return (g.coordinates as Ring[][]).flat();
  return [];
};

/**
 * 点の 1km メッシュ (3 次メッシュ、8 桁)。reverse_parcels.sql と同じく、緯度 × 120・(経度 − 100) × 80 の切り捨てで決める
 * (/v1/reverse の codes.mesh_1km は 1/1000 秒に丸めてから割るので、線の 1cm 手前で食い違うことがある)
 */
export const parcelMesh = (lat: number, lng: number): string => {
  const y = Math.floor(lat * 120);
  const x = Math.floor((lng - 100) * 80);
  const [p, u] = [Math.floor(y / 80), Math.floor(x / 80)];
  const [q, v] = [Math.floor((y % 80) / 10), Math.floor((x % 80) / 10)];
  return `${p}${String(u).padStart(2, "0")}${q}${v}${y % 10}${x % 10}`;
};

/** 辺からこれより近い点は、どちらの区画か決めない (m) */
export const EDGE_M = 0.01;

const M_PER_DEG = 111_320;

/** 点から線分までの距離 (m)。数 m の距離の比較なので正距円筒で近似する */
const segmentM = (lng: number, lat: number, a: readonly number[], b: readonly number[]): number => {
  const kx = M_PER_DEG * Math.cos((lat * Math.PI) / 180);
  const [ax, ay] = [(a[0] - lng) * kx, (a[1] - lat) * M_PER_DEG];
  const [bx, by] = [(b[0] - lng) * kx, (b[1] - lat) * M_PER_DEG];
  const [dx, dy] = [bx - ax, by - ay];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len));
  return Math.hypot(ax + t * dx, ay + t * dy);
};

const edges = (ring: Ring) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]] as const);

/** 点が輪の辺から EDGE_M 以内にあるか */
const onEdge = (rings: readonly Ring[], lng: number, lat: number): boolean =>
  rings.some((r) => edges(r).some(([a, b]) => segmentM(lng, lat, a, b) <= EDGE_M));

/** 偶奇規則。穴も飛び地も、全部の輪を通して数えれば正しく出る */
const inside = (rings: readonly Ring[], lng: number, lat: number): boolean =>
  rings
    .flatMap(edges)
    .filter(
      ([a, b]) =>
        a[1] > lat !== b[1] > lat && lng < ((b[0] - a[0]) * (lat - a[1])) / (b[1] - a[1]) + a[0],
    ).length %
    2 ===
  1;

/** 点を辺から離れた内側に含むか */
export const strictlyInside = (rings: readonly Ring[], lng: number, lat: number): boolean =>
  inside(rings, lng, lat) && !onEdge(rings, lng, lat);

const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

const parcelOf = (r: ReverseParcelRow): ReverseParcel | null => {
  const land = text(r.land_number);
  const file = text(r.file);
  const fude = text(r.fude_id);
  if (land === null || file === null || fude === null) return null;
  return {
    land_number: land,
    larger_section_town: text(r.larger_section_town),
    chome: text(r.chome),
    small_administrative_unit: text(r.small_administrative_unit),
    registry_map: { file, fude_id: fude, url: text(r.official_source_url) },
    municipal_map: { url: text(r.municipal_source_url) },
  };
};

/**
 * 点を内側に含む区画がちょうど 1 つならその筆。0 個 (区画の外・辺の上) や 2 個以上 (重なり) なら null。
 * 同じ区画の行 (source_id・source_row) は 1 つと数える
 */
export const parcelAt = (
  rows: readonly ReverseParcelRow[],
  lng: number,
  lat: number,
): ReverseParcel | null => {
  const hits = new Map(
    rows
      .filter((r) => strictlyInside(ringsOf(r.geometry), lng, lat))
      .map((r) => [`${String(r.source_id)}\u0000${String(r.source_row)}`, r]),
  );
  const [only] = hits.values();
  return hits.size === 1 && only ? parcelOf(only) : null;
};
