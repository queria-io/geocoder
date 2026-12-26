// 座標 → 地域コードの判定。境界タイルの 1 枚を読み、
// 点を含む多角形の code を返す。R2 や Worker に依らない純関数だけを置く。
// プロファイル API (queria-io/profile の src/boundary.ts) も同じ境界タイルを同じ読み方で読む。
// タイルの作り方・ズーム・レイヤー名を変えたら、向こうも直す
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

export type Level = "prefecture" | "city" | "small_area";

/** レイヤーごとに読むズーム。build-boundary-tiles.sh の -z (最大ズーム) と同じ */
export const LEVEL_ZOOM: Record<Level, number> = { prefecture: 10, city: 12, small_area: 13 };

export type TilePoint = { z: number; x: number; y: number; fx: number; fy: number };

/** Web メルカトルで点が入るタイルと、タイルの中の位置 (0〜1) */
export const tilePoint = (lng: number, lat: number, z: number): TilePoint => {
  const n = 2 ** z;
  const rad = (lat * Math.PI) / 180;
  const gx = ((lng + 180) / 360) * n;
  const gy = ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n;
  // メルカトルの範囲 (緯度 ±85.05°) の外は gy が 0〜n をはみ出す。y を負のまま渡すと
  // zxyToTileId は弾かずに別のタイルの番号を返す (北極近くの点が沖縄のタイルに化ける)。
  // 端のタイルに寄せれば fy が 0〜1 を大きく外れ、どの多角形にも入らず null になる
  const x = Math.min(Math.max(Math.floor(gx), 0), n - 1);
  const y = Math.min(Math.max(Math.floor(gy), 0), n - 1);
  return { z, x, y, fx: gx - x, fy: gy - y };
};

type Pt = { x: number; y: number };

/** 偶奇規則。穴も飛び地も、全部の輪を通して数えれば正しく出る */
const crossings = (ring: readonly Pt[], p: Pt): number =>
  ring.reduce((count, a, i) => {
    const b = ring[(i + 1) % ring.length];
    const straddles = a.y > p.y !== b.y > p.y;
    return straddles && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? count + 1 : count;
  }, 0);

export const contains = (rings: readonly (readonly Pt[])[], p: Pt): boolean =>
  rings.reduce((sum, ring) => sum + crossings(ring, p), 0) % 2 === 1;

/** タイルの layer から、点 (タイル内 0〜1) を含む地物の code。無ければ null */
export const codeAt = (tile: ArrayBuffer, layer: Level, fx: number, fy: number): string | null => {
  const found = new VectorTile(new PbfReader(tile)).layers[layer];
  if (!found) return null;
  const p = { x: fx * found.extent, y: fy * found.extent };
  for (let i = 0; i < found.length; i++) {
    const feature = found.feature(i);
    if (feature.type !== 3) continue;
    const [x1, y1, x2, y2] = feature.bbox();
    if (p.x < x1 || p.x > x2 || p.y < y1 || p.y > y2) continue;
    if (contains(feature.loadGeometry(), p)) return String(feature.properties.code);
  }
  return null;
};

export type Areas = {
  prefecture_code: string | null;
  city_code: string | null;
  estat_small_area_code: string | null;
  /** 点が実際に入った多角形の階層。どこにも入らなければ null */
  level: Level | null;
};

type ReadTile = (t: TilePoint) => Promise<ArrayBuffer | null>;

/** 点を含む level の区画の code。どの区画にも入らなければ null */
export const areaAt = async (
  level: Level,
  lng: number,
  lat: number,
  readTile: ReadTile,
): Promise<string | null> => {
  const t = tilePoint(lng, lat, LEVEL_ZOOM[level]);
  const tile = await readTile(t);
  return tile ? codeAt(tile, level, t.fx, t.fy) : null;
};

/** 市区町村のタイルに載っている code の全部 */
const codesIn = (tile: ArrayBuffer, layer: Level): ReadonlySet<string> => {
  const found = new VectorTile(new PbfReader(tile)).layers[layer];
  return new Set(
    Array.from({ length: found?.length ?? 0 }, (_, i) => String(found.feature(i).properties.code)),
  );
};

/**
 * 小地域のコードの頭 5 桁は、国勢調査の年の市区町村。そのあとに再編された市区町村 (2024 年の浜松市の区) では
 * 今のコードと合わないので、市区町村の境界に載っているときだけ使い、載っていなければ点が入る市区町村を使う
 */
const currentCity = (small: string | null, tile: ArrayBuffer | null, t: TilePoint) => {
  const surveyed = small?.slice(0, 5) ?? null;
  if (tile === null) return surveyed;
  if (surveyed !== null && codesIn(tile, "city").has(surveyed)) return surveyed;
  return codeAt(tile, "city", t.fx, t.fy) ?? surveyed;
};

export const resolveAreas = async (
  lng: number,
  lat: number,
  readTile: ReadTile,
): Promise<Areas> => {
  const t = tilePoint(lng, lat, LEVEL_ZOOM.city);
  const [small, cityTile] = await Promise.all([
    areaAt("small_area", lng, lat, readTile),
    readTile(t),
  ]);
  const city = currentCity(small, cityTile, t);
  const prefecture = city?.slice(0, 2) ?? (await areaAt("prefecture", lng, lat, readTile));
  return {
    prefecture_code: prefecture,
    city_code: city,
    estat_small_area_code: small,
    level: small ? "small_area" : city ? "city" : prefecture ? "prefecture" : null,
  };
};
