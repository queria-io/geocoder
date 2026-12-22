import { describe, expect, it } from "vitest";

import { filesFor } from "../src/data/source";
import { meshCodes } from "../src/answer";
import {
  parcelAt,
  parcelMesh,
  type ReverseParcelRow,
  ringsOf,
  strictlyInside,
} from "../src/reverse_parcel";

/** 経度 x0〜x1、緯度 y0〜y1 の四角 (GeoJSON の Polygon) */
const box = (x0: number, y0: number, x1: number, y1: number, hole?: number[]) =>
  JSON.stringify({
    type: "Polygon",
    coordinates: [
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
        [x0, y0],
      ],
      ...(hole
        ? [
            [
              [hole[0], hole[1]],
              [hole[2], hole[1]],
              [hole[2], hole[3]],
              [hole[0], hole[3]],
              [hole[0], hole[1]],
            ],
          ]
        : []),
    ],
  });

const row = (geometry: string, over: Partial<ReverseParcelRow> = {}): ReverseParcelRow => ({
  larger_section_town: "国府台",
  chome: null,
  small_administrative_unit: null,
  land_number: "27-16",
  file: "22211-0828-320.xml",
  fude_id: "H000000404",
  official_source_url: "https://example.test/chizu.zip",
  source_id: "s1",
  source_row: 1,
  municipal_source_url: "https://example.test/chibanzu",
  geometry,
  ...over,
});

describe("strictlyInside", () => {
  const rings = ringsOf(box(137.0, 34.0, 137.001, 34.001));
  it("内側の点は入る", () => {
    expect(strictlyInside(rings, 137.0005, 34.0005)).toBe(true);
  });
  it("外の点は入らない", () => {
    expect(strictlyInside(rings, 137.002, 34.0005)).toBe(false);
  });
  it("辺の上の点は入らない", () => {
    expect(strictlyInside(rings, 137.0005, 34.0)).toBe(false);
    expect(strictlyInside(rings, 137.001, 34.0005)).toBe(false);
  });
  it("穴の中は入らない", () => {
    const holed = ringsOf(
      box(137.0, 34.0, 137.001, 34.001, [137.0004, 34.0004, 137.0006, 34.0006]),
    );
    expect(strictlyInside(holed, 137.0005, 34.0005)).toBe(false);
    expect(strictlyInside(holed, 137.0002, 34.0002)).toBe(true);
  });
  it("MultiPolygon はどれかの形に入れば入る", () => {
    const multi = JSON.stringify({
      type: "MultiPolygon",
      coordinates: [
        JSON.parse(box(137.0, 34.0, 137.001, 34.001)).coordinates,
        JSON.parse(box(137.002, 34.0, 137.003, 34.001)).coordinates,
      ],
    });
    expect(strictlyInside(ringsOf(multi), 137.0025, 34.0005)).toBe(true);
    expect(strictlyInside(ringsOf(multi), 137.0015, 34.0005)).toBe(false);
  });
  it("解析済みの GeoJSON (Parquet の JSON 型の列) も読む", () => {
    const shape = JSON.parse(box(137.0, 34.0, 137.001, 34.001)) as unknown;
    expect(strictlyInside(ringsOf(shape), 137.0005, 34.0005)).toBe(true);
  });
  it("読めない値は空", () => {
    expect(ringsOf("{")).toEqual([]);
  });
  it("多角形でない値は空", () => {
    expect(ringsOf(JSON.stringify({ type: "Point", coordinates: [137, 34] }))).toEqual([]);
    expect(ringsOf(null)).toEqual([]);
  });
});

describe("parcelAt", () => {
  const a = row(box(137.0, 34.0, 137.001, 34.001));
  it("点を含む区画が 1 つなら、原典の地番と出典を返す", () => {
    expect(parcelAt([a], 137.0005, 34.0005)).toEqual({
      land_number: "27-16",
      larger_section_town: "国府台",
      chome: null,
      small_administrative_unit: null,
      registry_map: {
        file: "22211-0828-320.xml",
        fude_id: "H000000404",
        url: "https://example.test/chizu.zip",
      },
      municipal_map: { url: "https://example.test/chibanzu" },
    });
  });
  it("小字は原典の値のまま返し、無ければ null", () => {
    const withKoaza = row(box(137.0, 34.0, 137.001, 34.001), {
      small_administrative_unit: "桜新田",
    });
    expect(parcelAt([withKoaza], 137.0005, 34.0005)?.small_administrative_unit).toBe("桜新田");
  });
  it("区画の外は null", () => {
    expect(parcelAt([a], 137.002, 34.0005)).toBeNull();
  });
  it("隣の区画との境目の上は null", () => {
    const b = row(box(137.001, 34.0, 137.002, 34.001), { source_row: 2, land_number: "28" });
    expect(parcelAt([a, b], 137.001, 34.0005)).toBeNull();
    expect(parcelAt([a, b], 137.0015, 34.0005)?.land_number).toBe("28");
  });
  it("点を含む区画が 2 つ以上 (重なり) なら null", () => {
    const b = row(box(137.0, 34.0, 137.001, 34.001), { source_row: 2, land_number: "28" });
    expect(parcelAt([a, b], 137.0005, 34.0005)).toBeNull();
  });
  it("同じ区画の行は 1 つと数える", () => {
    expect(parcelAt([a, { ...a }], 137.0005, 34.0005)?.land_number).toBe("27-16");
  });
  it("地番か筆の無い行は返さない", () => {
    expect(
      parcelAt([row(a.geometry as string, { land_number: "" })], 137.0005, 34.0005),
    ).toBeNull();
    expect(parcelAt([row(a.geometry as string, { fude_id: null })], 137.0005, 34.0005)).toBeNull();
  });
  it("行が無ければ null", () => {
    expect(parcelAt([], 137.0005, 34.0005)).toBeNull();
  });
});

describe("filesFor (逆引きの地番の区画)", () => {
  const keys = [
    "d/address/reverse_parcels/local_government_code=222119/mesh_1km_code=51374664/a.parquet",
    "d/address/reverse_parcels/local_government_code=222119/mesh_1km_code=51374665/b.parquet",
    "d/address/reverse_parcels/local_government_code=112224/mesh_1km_code=53394611/c.parquet",
  ];
  it("市区町村とメッシュが同じファイルだけを読む", () => {
    expect(filesFor(keys, { local_government_code: "222119", mesh_1km_code: "51374664" })).toEqual([
      keys[0],
    ]);
  });
  it("メッシュを渡さなければ読まない", () => {
    expect(filesFor(keys, { local_government_code: "222119" })).toEqual([]);
  });
});

describe("parcelMesh", () => {
  it("線から離れた点は codes の 3 次メッシュと同じ", () => {
    expect(parcelMesh(35.6812, 139.7671)).toBe(meshCodes(35.6812, 139.7671).mesh_1km);
    expect(parcelMesh(34.7197, 137.8473)).toBe(meshCodes(34.7197, 137.8473).mesh_1km);
  });
  it("線のすぐ手前は切り捨てで手前のメッシュ", () => {
    // 緯度 35.675 (= 4281 / 120) の線の 1cm ほど南
    expect(parcelMesh(35.675 - 1e-7, 139.7671)).toBe("53394601");
    expect(parcelMesh(35.675, 139.7671)).toBe("53394611");
  });
});
