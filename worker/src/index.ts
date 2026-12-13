import { WorkerEntrypoint } from "cloudflare:workers";
// 座標から都道府県・市区町村・町丁目のコードを返す逆ジオコーダー (README.md)。
//
// DuckDB もデータベースも使わない。地図用に R2 へ置いた境界の PMTiles から、点の入るタイルを
// Range で 1 枚だけ読み、点を含む多角形を JS で探す。待機中の費用はかからず、1 回の問い合わせは
// R2 の読み 1〜2 回と数ミリ秒の計算で済む
import { logEntry, type RequestLogEntry, type RequestLogEnv, sendLog } from "./request_log";
import {
  EtagMismatch,
  PMTiles,
  type RangeResponse,
  ResolvedValueCache,
  type Source,
} from "pmtiles";

import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import { cors } from "hono/cors";

import {
  ABR_ATTRIBUTION,
  ISJ_ATTRIBUTION,
  ESTIMATED_PARCELS_ATTRIBUTION,
  CHIBAN_MAP_ATTRIBUTION,
  PARCEL_MATCH_ATTRIBUTION,
  MUNICIPAL_RESIDENCE_ATTRIBUTION,
  FORMER_CITY_ATTRIBUTION,
  csvColumns,
  type Extras,
  type Include,
  forwardAnswer,
  forwardFeature,
  INCLUDES,
  lgCodeOf,
  meshCodes,
  parseInclude,
  parseNames,
  POSTAL_ATTRIBUTION,
  CITY_HISTORY_ATTRIBUTION,
  SMALL_AREA_ATTRIBUTION,
  toCsv,
  versionOf,
} from "./answer";
import {
  autocompleteDeps,
  cityHistoryOf,
  codeDeps,
  dataVersion,
  ErrAddressTooLong,
  ErrEmptyAddress,
  ErrNoCodeTables,
  geocode,
  lookupFor,
  nearby,
  parcelNear,
  type ForwardEnv,
  type Lookup,
} from "./forward";
import { autocomplete } from "./autocomplete";
import { LINKED, lookupCode, normalizeCode } from "./codes";
import { MAX_KEYS, regroup } from "./city_history";
import { STEPS, type Step } from "./evidence";
import {
  publicCode,
  publicNearby,
  PUBLIC_LINKED,
  PUBLIC_SYSTEMS,
  type PublicSystem,
  toInternalSystem,
  publicSuggestion,
  PUBLIC_MAX_LEVELS,
  PUBLIC_SUGGESTION_LEVELS,
  toInternalMaxLevel,
  PUBLIC_COORDINATE_LEVELS,
  PUBLIC_LEVELS,
  PUBLIC_POINT_TYPES,
} from "./public";
import { type Level, resolveAreas, type TilePoint } from "./lookup";
import { parcelMesh } from "./reverse_parcel";
import { emptyIDs, emptyMachiaza, emptySA, type MatchedResult } from "./address";
import { tryCatchAsync } from "./result";
import { httpBucket } from "./data/http";
import { checkKey, type KeyService } from "./keys";

export interface Env extends ForwardEnv, RequestLogEnv {
  BUCKET: R2Bucket;
  /** R2 の boundaries/ に置いた境界タイルのファイル名 */
  BOUNDARY_TILES_FILE: string;
  /** API キーの照合 (keys.ts)。無いときは照合しない */
  KEYS?: KeyService;
}

/** R2 のオブジェクトを PMTiles の Source として読む */
class R2Source implements Source {
  constructor(
    private readonly bucket: R2Bucket,
    private readonly key: string,
  ) {}

  getKey(): string {
    return this.key;
  }

  async getBytes(offset: number, length: number, _signal?: AbortSignal, etag?: string) {
    const object = await this.bucket.get(this.key, {
      range: { offset, length },
      onlyIf: etag ? { etagMatches: etag } : undefined,
    });
    if (!object) throw new Error(`not found: ${this.key}`);
    if (!("body" in object)) throw new EtagMismatch();
    return { data: await object.arrayBuffer(), etag: object.etag } satisfies RangeResponse;
  }
}

// ヘッダとディレクトリは isolate の中で使い回す。問い合わせごとに読み直すと R2 の往復が 3 回増える
const cache = new ResolvedValueCache(25, undefined);
const archives = new Map<string, PMTiles>();

const archive = (env: Env): PMTiles => {
  const key = `boundaries/${env.BOUNDARY_TILES_FILE}`;
  let found = archives.get(key);
  if (!found) {
    found = new PMTiles(new R2Source(env.BUCKET, key), cache);
    archives.set(key, found);
  }
  return found;
};

// 境界タイルの元データ。町丁目が当たったときは上の階層のコードも
// 町丁目のコードから取るので、出典は当たった階層の 1 つだけ
const ATTRIBUTION: Record<Level, string> = {
  small_area: "「国勢調査 境界データ（小地域）」（総務省統計局、e-Stat）を加工して作成",
  city: "「国土数値情報（行政区域データ）」（国土交通省）を加工して作成",
  prefecture: "「国土数値情報（行政区域データ）」（国土交通省）を加工して作成",
};

/** エラーの code。HTTP のステータスごとに 1 つで、一度出したら意味を変えない */
const ERROR_CODES = {
  400: "invalid_request",
  404: "not_found",
  405: "method_not_allowed",
  429: "rate_limited",
  502: "internal",
} as const;

/** キーの照合で断ったときの code (keys.ts)。401 と 403 はここからだけ返る */
const KEY_ERROR_CODES = ["invalid_key", "key_suspended", "origin_not_allowed"] as const;

const fail = <S extends keyof typeof ERROR_CODES>(
  c: Context,
  status: S,
  message: string,
  cacheControl: string,
  headers: Record<string, string> = {},
) =>
  c.json({ error: { code: ERROR_CODES[status], message } }, status, {
    ...headers,
    "Cache-Control": cacheControl,
  });

const methodNotAllowed = (c: Context, allow: string) =>
  fail(c, 405, `${allow} で呼んでください`, "no-store", { Allow: allow });

/**
 * 緯度・経度の文字列。空や数値でないものは弾き、小数 6 桁 (約 10cm) に丸める。
 * それより細かい差は答えを変えないので、キャッシュの鍵がそろう
 */
const coord = (name: string, min: number, max: number, example: string) =>
  z
    .string()
    .trim()
    .min(1)
    .transform(Number)
    .pipe(z.number().min(min).max(max))
    .transform((n) => Math.round(n * 1e6) / 1e6)
    // 入力は文字列だが、仕様書には数値として書く (利用者が仕様書から SDK を作るとき困らないように)
    .openapi({ param: { name, in: "query" }, type: "number", example: Number(example) } as never);

const Level = z.enum(["prefecture", "city", "small_area"]).nullable();

const ErrorBody = z
  .object({
    error: z.object({
      code: z.enum([...Object.values(ERROR_CODES), ...KEY_ERROR_CODES]).openapi({
        description:
          "エラーの種類。invalid_request は 400、invalid_key は 401、key_suspended と origin_not_allowed は 403、not_found は 404、method_not_allowed は 405、rate_limited は 429、internal は 502",
      }),
      message: z.string().openapi({ description: "人が読む説明" }),
    }),
  })
  .openapi("Error");

/** キーの照合で返すことのある応答。どの /v1 の口にも付く */
const KEY_RESPONSES = {
  401: {
    content: { "application/json": { schema: ErrorBody } },
    description: "API キーが正しくない (invalid_key)",
  },
  403: {
    content: { "application/json": { schema: ErrorBody } },
    description:
      "キーが止められている (key_suspended) か、キーに登録していない Origin から呼んだ (origin_not_allowed)",
  },
  429: {
    content: { "application/json": { schema: ErrorBody } },
    description:
      "呼び出しの回数が上限を超えた。無料のキーは 1 分に 300 回・1 日 5 万回、Pro のキーは 1 分に 3,000 回、キーなしは IP アドレスごとに 1 分に 10 回・1 日 100 回",
  },
} as const;

/** 結果に使った Queria のデータセット (所有者/名前) */
const DATASET = "queria/geocoder";

const Source = z
  .object({
    dataset: z.string().nullable().openapi({
      description:
        "結果に使った Queria のデータセット (所有者/名前)。境界タイルだけを読んだ逆引き (include=address なし) は null",
    }),
    version: z.string().openapi({ description: "結果に使ったデータのバージョン" }),
    attribution: z
      .array(z.string())
      .openapi({ description: "出典の表示。結果を公開するときは一緒に表示する" }),
  })
  .openapi("Source");

/** names は項目の組の名前と中身 */
const includeParam = (names: Readonly<Record<string, string>>) =>
  z
    .string()
    .optional()
    .openapi({
      param: {
        name: "include",
        in: "query",
        description: [
          "結果に含める項目の組をカンマ区切りで指定する。",
          ...Object.entries(names).map(([k, v]) => `- ${k}: ${v}`),
        ].join("\n"),
      },
      example: Object.keys(names)[0],
    });

const ReverseCodes = z
  .object({
    prefecture_code: z.string().nullable().openapi({ description: "都道府県コード (2 桁)" }),
    city_code: z.string().nullable().openapi({ description: "全国地方公共団体コードの頭 5 桁" }),
    mesh_1km: z.string().openapi({ description: "標準地域メッシュ (3 次、8 桁)" }),
    mesh_500m: z.string().openapi({ description: "2 分の 1 地域メッシュ (9 桁)" }),
    mesh_250m: z.string().openapi({ description: "4 分の 1 地域メッシュ (10 桁)" }),
  })
  .openapi("ReverseCodes");

const REVERSE_INCLUDES = ["address", "codes", "parcel"] as const;

const ReverseParcel = z
  .object({
    land_number: z.string().openapi({
      description: "登記所備付地図 (法務省) の地番。原典のまま (「27-16」)",
      example: "27-16",
    }),
    larger_section_town: z
      .string()
      .nullable()
      .openapi({ description: "登記所備付地図の大字・町。原典のまま" }),
    chome: z
      .string()
      .nullable()
      .openapi({ description: "登記所備付地図の丁目。原典のまま (全角数字)。無ければ null" }),
    small_administrative_unit: z.string().nullable().openapi({
      description:
        "登記所備付地図の小字。原典に無ければ null。null は小字が無いことを意味しない (ほかのデータから補わない)。null のときは、大字・丁目・地番だけで完全な所在地とはみなさない",
    }),
    registry_map: z
      .object({
        file: z.string().openapi({ description: "筆が載っている地図 XML のファイル名" }),
        fude_id: z.string().openapi({ description: "地図 XML の中の筆の ID" }),
        url: z
          .string()
          .nullable()
          .openapi({ description: "登記所備付地図 (法務省) の配布ファイルの URL" }),
      })
      .openapi({ description: "対応する登記所備付地図の筆" }),
    municipal_map: z
      .object({
        url: z
          .string()
          .nullable()
          .openapi({ description: "市区町村の地番図の案内ページ (出典と利用条件)" }),
      })
      .openapi({ description: "点を含んだ市区町村の地番図の区画の出典" }),
  })
  .openapi("ReverseParcel");

const ReverseAddress = z
  .object({
    full_address: z.string().openapi({ description: "近くの点の住所" }),
    full_address_en: z.string().nullable().openapi({
      description: "full_address のローマ字表記。作り方は正引きの full_address_en と同じ",
    }),
    match_level: z.enum(PUBLIC_LEVELS).nullable().openapi({
      description:
        "住所がどこまで細かいか (larger_section_town・chome・small_administrative_unit・block_number・residence_number)",
    }),
    latitude: z.number().openapi({ description: "その住所の点の緯度" }),
    longitude: z.number().openapi({ description: "その住所の点の経度" }),
    distance_m: z.number().openapi({ description: "渡した座標からその点までの距離 (m)" }),
    street_address_id: z
      .string()
      .openapi({ description: "アドレス・ベース・レジストリの町字 ID (7 桁)" }),
  })
  .openapi("ReverseAddress");

const ReverseResult = z
  .object({
    latitude: z.number(),
    longitude: z.number(),
    local_government_code: z
      .string()
      .nullable()
      .openapi({ description: "全国地方公共団体コード (6 桁、検査数字つき)" }),
    small_area_code: z
      .string()
      .nullable()
      .openapi({ description: "国勢調査の小地域コード。ABR の町字ではない" }),
    match_level: Level.openapi({
      description: "点が実際に入った区画の階層。どこにも入らなければ null",
    }),
    address: ReverseAddress.nullable().optional().openapi({
      description:
        "include=address のときだけ。市区町村の中でいちばん近い町字・街区・住居の点の住所。町字の形は見ていないので、境目の近くでは隣の町字になることがある。市区町村に入らなければ null",
    }),
    codes: ReverseCodes.optional().openapi({ description: "include=codes のときだけ" }),
    parcel: ReverseParcel.nullable().optional().openapi({
      description:
        "include=parcel のときだけ。点を含む筆の地番。任意座標系の登記所備付地図の筆に 1 対 1 で対応した市区町村の地番図の区画から引く。点を含む区画がちょうど 1 つで、辺の上でなく、同じ場所に公共座標の登記所備付地図の筆や地番図のほかの区画が重ならず、区画が境界で決めた市区町村 (政令市は区) のものであるときだけ返し、ほかは null。地番図の無い市区町村も null。address は近くの点の住所のままで、この地番に置き換えない",
    }),
    source: Source,
  })
  .openapi("ReverseResult");

const reverseRoute = createRoute({
  method: "get",
  path: "/v1/reverse",
  summary: "座標から市区町村・小地域のコードを取得する",
  request: {
    query: z.object({
      latitude: coord("latitude", -90, 90, "35.6812"),
      longitude: coord("longitude", -180, 180, "139.7671"),
      include: includeParam({
        address: "近くの町字・街区・住居の住所 (address)",
        codes: "都道府県コード・市区町村コード・地域メッシュ (codes)",
        parcel: "点を含む筆の地番 (parcel)。地番図のある市区町村だけ",
      }),
    }),
  },
  responses: {
    200: { content: { "application/json": { schema: ReverseResult } }, description: "判定の結果" },
    400: {
      content: { "application/json": { schema: ErrorBody } },
      description: "座標が範囲外か数値でない",
    },
    ...KEY_RESPONSES,
    502: {
      content: { "application/json": { schema: ErrorBody } },
      description: "境界か住所のデータを読み込めない",
    },
  },
});

const readTileOf =
  (env: Env) =>
  async ({ z, x, y }: TilePoint) =>
    (await archive(env).getZxy(z, x, y))?.data ?? null;

const reverse = async (lat: number, lng: number, groups: ReadonlySet<string>, env: Env) => {
  const { level, prefecture_code, city_code, estat_small_area_code } = await resolveAreas(
    lng,
    lat,
    readTileOf(env),
  );
  const lg_code = lgCodeOf(city_code);
  const withAddress = groups.has("address");
  const withParcel = groups.has("parcel");
  // 地番の区画が読めなくても、住所とコードは返す。そのときの答えはキャッシュに置かない
  let parcelFailed = false;
  const [address, parcel] = await Promise.all([
    withAddress && lg_code ? nearby(env, lg_code, lat, lng) : null,
    withParcel && lg_code
      ? parcelNear(env, lg_code, parcelMesh(lat, lng), lat, lng).catch((e: unknown) => {
          console.error("geocoder: reverse parcel", e);
          parcelFailed = true;
          return null;
        })
      : null,
  ]);
  const body = {
    latitude: lat,
    longitude: lng,
    local_government_code: lg_code,
    small_area_code: estat_small_area_code,
    match_level: level,
    ...(withAddress ? { address: address === null ? null : publicNearby(address) } : {}),
    ...(groups.has("codes")
      ? { codes: { prefecture_code, city_code, ...meshCodes(lat, lng) } }
      : {}),
    ...(withParcel ? { parcel } : {}),
    source: {
      dataset: address || parcel ? DATASET : null,
      version: versionOf(env.BOUNDARY_TILES_FILE),
      attribution: [
        ...(level === null ? [] : [ATTRIBUTION[level]]),
        ...(address ? [ABR_ATTRIBUTION] : []),
        ...(parcel ? [PARCEL_MATCH_ATTRIBUTION] : []),
      ],
    },
  };
  return { body, cacheable: !parcelFailed };
};

export const app = new OpenAPIHono<{ Bindings: Env }>({
  defaultHook: (result, c) =>
    result.success
      ? undefined
      : fail(
          c,
          400,
          c.req.path === "/v1/codes/city/current"
            ? `rows に code (文字列) と values (数値か null の項目) の組を 1〜${REGROUP_MAX} 件の配列で渡してください`
            : c.req.path.startsWith("/v1/codes/")
              ? CODES_PARAM_ERROR
              : c.req.path.endsWith("/batch") &&
                  result.error.issues.some(
                    (i) => i.path.includes("address") || i.path.includes("addresses"),
                  )
                ? `住所を 1〜${BATCH_MAX} 件渡してください (POST は addresses の配列、GET は address の繰り返し)`
                : result.error.issues.some((i) => i.path.includes("address"))
                  ? "address を 1〜100 文字で渡してください"
                  : result.error.issues.some((i) => i.path.includes("limit"))
                    ? `limit は 1〜${c.req.path === "/v1/autocomplete" ? AUTOCOMPLETE_MAX : 10} の整数で渡してください`
                    : result.error.issues.some((i) => i.path.includes("max_level"))
                      ? `max_level は ${PUBLIC_MAX_LEVELS.join("・")} のどれかで渡してください`
                      : result.error.issues.some((i) => i.path.includes("format"))
                        ? "format は json・geojson・csv のどれかで渡してください"
                        : result.error.issues.some(
                              (i) =>
                                i.path.includes("prefecture_code") || i.path.includes("city_code"),
                            )
                          ? "prefecture_code は 2 桁、city_code は 5 桁か 6 桁の数字で渡してください"
                          : result.error.issues.some((i) => i.path.includes("addresses"))
                            ? `addresses に住所の文字列を 1〜${BATCH_MAX} 件の配列で渡してください`
                            : "latitude と longitude を数値で渡してください",
          "no-store",
        ),
});

app.use("*", cors({ origin: "*", allowMethods: ["GET", "POST"] }));

// API キーと Origin を照合し、上限を数える (keys.ts)。データを読む前に断る
app.use("/v1/*", async (c, next) => {
  if (c.req.method === "OPTIONS") return next();
  // 照合の Worker が落ちたときも、ほかの失敗と同じ JSON で返す
  const checked = await checkKey(c.env.KEYS, "geocoder", c.req.raw).catch((e: unknown) => {
    console.error("key check failed", e);
    return null;
  });
  if (checked === null) return fail(c, 502, "API キーを照合できませんでした", "no-store");
  if (!checked.ok) {
    return c.json({ error: { code: checked.code, message: checked.message } }, checked.status, {
      "Cache-Control": "no-store",
    });
  }
  return next();
});

const nullableStrings = (keys: readonly string[]) =>
  Object.fromEntries(keys.map((k) => [k, z.string().nullable()]));

/** format=geojson の住所の区切り。abr-geocoder と同じ項目 */
const AbrStructuredAddress = z
  .object(
    nullableStrings([
      "pref",
      "county",
      "city",
      "ward",
      "kyoto_st",
      "oaza_cho",
      "chome",
      "koaza",
      "machiaza_dist",
      "blk_num",
      "rsdt_num",
      "rsdt_num2",
      "prc_num1",
      "prc_num2",
      "prc_num3",
    ]),
  )
  .openapi("AbrStructuredAddress", {
    description: "format=geojson の住所の区切り。項目名は abr-geocoder と同じ",
  });

const described = (entries: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(entries).map(([k, d]) => [k, z.string().nullable().openapi({ description: d })]),
  );

const StructuredAddress = z
  .object(
    described({
      prefecture: "都道府県",
      county: "郡",
      city: "市区町村。政令指定都市は市の名前で、区は ward",
      ward: "政令指定都市の区",
      kyoto_street: "京都の通り名 (「烏丸通鞍馬口上る」)。住所では町名の前に書く",
      street_address: "町字。大字・町、丁目、小字をつないだもの",
      larger_section_town: "大字・町",
      chome: "丁目",
      small_administrative_unit: "小字",
      street_address_qualifier:
        "同じ市区町村に同じ名前の町字があるときに見分けるための文字列。住所の表記には含まれない",
      city_block: "番地以下。街区符号と住居番号、または地番を「-」でつないだもの (「1-3」)",
      block_number: "住居表示の街区符号 (「○番」)",
      residence_number: "住居表示の住居番号 (「○号」)。枝番は「-」でつなぐ",
      land_number: "地番。本番と枝番を「-」でつないだもの (「45-11」)",
    }),
  )
  .openapi("StructuredAddress", {
    description:
      "住所の区切り。項目名は Queria の vocabulary (デジタル庁の GIF の語) と同じ。当たらなかった区切りは null",
  });

const AbrIds = z.object(
  nullableStrings([
    "lg_code",
    "machiaza_id",
    "rsdt_addr_flg",
    "blk_id",
    "rsdt_id",
    "rsdt2_id",
    "prc_id",
  ]),
);

/** format=geojson の ids。abr-geocoder と同じ項目 */
const AbrIdsSchema = AbrIds.openapi("AbrIds", {
  description:
    "format=geojson の ID。項目名は abr-geocoder と同じ。rsdt_addr_flg は '1' が住居表示、'0' が地番の町字",
});

const Ids = z
  .object({
    local_government_code: z
      .string()
      .nullable()
      .openapi({ description: "全国地方公共団体コード (6 桁、検査数字つき)" }),
    street_address_id: z.string().nullable().openapi({
      description:
        "アドレス・ベース・レジストリの町字 ID (7 桁)。丁目を省いた町名 (「学園南」) に照合したときは、丁目の町字 ID の頭 4 桁 (大字・町) に 000 を付けたもので、町字の表に行が無いことがある",
    }),
    street_address_code: z.string().nullable().openapi({
      description:
        "local_government_code と street_address_id をつないだ 13 桁。/v1/codes/street_address/{code} にそのまま渡せる。町字まで照合できなければ null",
    }),
    displayed_address_flag: z.boolean().nullable().openapi({
      description: "住居表示の町字なら true、地番の町字なら false。決まらなければ null",
    }),
    ...described({
      block_id: "アドレス・ベース・レジストリの街区 ID",
      residence_id: "アドレス・ベース・レジストリの住居 ID",
      residence_branch_id: "アドレス・ベース・レジストリの住居 2 ID (住居番号の枝番)",
      land_id: "アドレス・ベース・レジストリの地番 ID",
    }),
  })
  .openapi("Ids", { description: "当たった行の ID" });

const LEVEL_DESCRIPTION =
  "prefecture は都道府県、city は市区町村、larger_section_town は大字・町、chome は丁目、small_administrative_unit は小字、block_number は住居表示の街区、residence_number は住居表示の住居、land_number は地番";
const MatchLevel = z.enum(PUBLIC_LEVELS);
const CoordinatesLevel = z.enum(PUBLIC_COORDINATE_LEVELS);

/** format=geojson の段。abr-geocoder と同じ値 */
const ABR_MATCH_LEVELS = [
  "pref",
  "city",
  "machiaza",
  "machiaza_detail",
  "rsdtdsp_blk",
  "rsdtdsp_rsdt",
  "parcel",
] as const;
const AbrMatchLevel = z.enum(ABR_MATCH_LEVELS);
const AbrCoordinatesLevel = z.enum([...ABR_MATCH_LEVELS, "parcel_parent"]);

const ForwardCodes = z
  .object({
    prefecture_code: z.string().nullable().openapi({ description: "都道府県コード (2 桁)" }),
    city_code: z
      .string()
      .nullable()
      .openapi({ description: "全国地方公共団体コードの頭 5 桁。都道府県までなら null" }),
    postal_code: z.string().nullable().openapi({ description: "町字の郵便番号 (7 桁)" }),
    mesh_1km: z.string().nullable().openapi({ description: "標準地域メッシュ (3 次、8 桁)" }),
    mesh_500m: z.string().nullable().openapi({ description: "2 分の 1 地域メッシュ (9 桁)" }),
    mesh_250m: z.string().nullable().openapi({ description: "4 分の 1 地域メッシュ (10 桁)" }),
  })
  .openapi("ForwardCodes");

const optional = <T extends z.ZodTypeAny>(t: T, group: string) =>
  t.optional().openapi({ description: `include=${group} のときだけ` });

const smallArea = z
  .string()
  .nullable()
  .openapi({ description: "座標が入る国勢調査の小地域コード。include=small_area のときだけ" });

const EvidencePoint = z
  .object({
    dataset: z
      .enum([
        "address_br",
        "nlftp",
        "estimated_parcels",
        "municipal_chiban",
        "municipal_chibanzu",
        "municipal_residential_address",
      ])
      .nullable()
      .openapi({
        description:
          "点を取った Queria のデータセット。address_br はアドレス・ベース・レジストリ (デジタル庁)、nlftp は国土数値情報の街区レベル位置参照情報 (国土交通省)、estimated_parcels は登記所備付地図 (法務省) の筆を建物と道路に合わせて置いた推定位置、municipal_chiban は市区町村が公開した地番図、municipal_chibanzu は任意座標系の登記所備付地図 (法務省) の筆に町字と地番で 1 対 1 に対応した市区町村の地番図の区画、municipal_residential_address は市区町村が公開した住居表示台帳。ほかの点から求めた町字の代表点 (street_address_derived) は null",
      }),
    point_type: z.enum(PUBLIC_POINT_TYPES).openapi({
      description:
        "点の種類。residence_number は住居表示の住居、block_number は住居表示の街区、land_number は地番、parent_land_number は地番の親番、history は位置参照情報の過去のバージョンの点、street_address は町字の代表点、street_address_derived は町字に自前の代表点が無く、上位の町字の点や下の点の平均などから求めた点 (dataset は null)、city は市区町村の代表点、prefecture は都道府県の代表点",
    }),
    rank: z.number().int().nullable().openapi({
      description:
        "同じ住所に点が複数あるときの優先順位 (小さいほど先)。町字・市区町村・都道府県の代表点は null",
    }),
    keys: z
      .object({
        ...nullableStrings([
          "local_government_code",
          "street_address_id",
          "block_id",
          "residence_id",
          "residence_branch_id",
          "land_id",
        ]),
        number: z.string().nullable().openapi({
          description:
            "点の行の番号 (「3-1」)。点の無い地番を親番の点で照合したときは、点を取った親番 (「45」)",
        }),
      })
      .openapi({
        description:
          "点の行の鍵。ID はアドレス・ベース・レジストリの ID。住居表示台帳図から補完した住居番号の block_id には、台帳図と照合できた街区の ID が入る。照合の索引の番号の点は local_government_code・street_address_id と number で引く",
      }),
  })
  .openapi("EvidencePoint");

const Evidence = z
  .object({
    point: EvidencePoint.nullable().openapi({
      description:
        "座標を取った点。座標が無いとき、市区町村まで照合できなかったとき、照合の索引の無いデータ、点の種類か出典がこの一覧に無いときは null",
    }),
    matched: z
      .object({
        area: z
          .string()
          .nullable()
          .openapi({ description: "照合した区域の名前 (照合の索引の表記)" }),
        number: z.string().nullable().openapi({ description: "照合した番号 (「3-1」)" }),
        skipped: z.string().nullable().openapi({
          description:
            "区域と番号の間で読み飛ばした文字 (正規化した表記。数字は算用数字、区切りは「-」)。無ければ null",
        }),
      })
      .openapi({ description: "住所のどこをどの区域・番号に照合したか" }),
    steps: z.array(z.enum(Object.keys(STEPS) as [Step, ...Step[]])).openapi({
      description: `照合で使った段 (使った順)。${Object.entries(STEPS)
        .map(([k, v]) => `${k}: ${v}`)
        .join("。")}`,
    }),
  })
  .openapi("Evidence");

const GeocodeResult = z
  .object({
    full_address: z.string().openapi({ description: "照合できた住所の表記 (連結表記)" }),
    full_address_en: z.string().nullable().openapi({
      description:
        "full_address のローマ字表記 (「1-3 Kioicho, Chiyoda-ku, Tokyo」)。小さい単位から書き、カンマで区切る。ABR のローマ字を使い、ABR にローマ字の無い町字は ABR の読み (カナ) からヘボン式で変換する (長音は書かない)。読みも無い名前や京都の通り名を含む住所は null",
    }),
    unmatched_address: z
      .array(z.string())
      .nullable()
      .openapi({ description: "照合できずに残った部分 (番号・建物名など)。残りが無ければ null" }),
    latitude: z.number().nullable().openapi({ description: "緯度 (世界測地系)" }),
    longitude: z.number().nullable().openapi({ description: "経度 (世界測地系)" }),
    match_level: MatchLevel.openapi({
      description: `住所をどの区切りまで照合できたか。${LEVEL_DESCRIPTION}`,
    }),
    coordinates_level: CoordinatesLevel.nullable().openapi({
      description:
        "座標を取った代表点の階層。値の意味は match_level と同じ。番号まで照合できてもその代表点に座標が無ければ、地番は親番の点 (parent_land_number)、それも無ければ町字の代表点で埋め、町字の区切り (larger_section_town・chome・small_administrative_unit) になる。parent_land_number は地番の親番 (「28番地10」の「28」) の点で、ABR の親番の筆の点、国交省の街区レベル位置参照情報の点、ABR・市区町村の地番図 (municipal_chiban・municipal_chibanzu)・登記所備付地図の筆の推定位置 (estimated_parcels) の枝番の筆の点の平均の順に取る (ABR にその地番の点が無いとき)。これらの地番の点は代表点。市区町村が公開した住居表示台帳にある住居番号を完全一致で補完した場合は、建物に対応する住居番号点を返す",
    }),
    coordinates_estimated: z.boolean().openapi({
      description:
        "座標が推定位置か。true は、任意座標系の登記所備付地図 (法務省) の筆を建物と道路に合わせて置いた推定位置 (Queria の estimated_parcels) の筆の重心から取ったもの。確信の持てた筆だけを使う",
    }),
    local_government_code: z
      .string()
      .nullable()
      .openapi({ description: "全国地方公共団体コード (6 桁、検査数字つき)" }),
    ambiguous: z.boolean().openapi({
      description:
        "住所から 1 つに決められない候補が複数あり、そのうち 1 つを選んだか。市区町村名の無い住所で同じ町名を持つ市区町村が複数あるときと、地番に甲乙丙丁が書かれておらず、甲乙丙丁の違いだけの地番が複数あるときに true になる。市区町村は prefecture_code・city_code で絞れる",
    }),
    candidates: z.number().int().openapi({
      description:
        "照合できた候補の数 (ふつうは 1)。市区町村の候補は人口の多い順、地番の候補は代表点の優先順位の順に並ぶ。limit を増やすと全部を受け取れる",
    }),
    score: optional(
      z.number().openapi({ description: "候補の並び順に使う一致の度合い。1 は完全一致" }),
      "match",
    ),
    structured_address: optional(StructuredAddress, "structured_address"),
    ids: optional(Ids, "ids"),
    codes: optional(ForwardCodes, "codes"),
    small_area_code: smallArea.optional(),
    evidence: optional(Evidence, "evidence"),
  })
  .openapi("GeocodeResult");

/** 1 つの住所の答え。単発も一括もこの形 */
const ForwardItem = z
  .object({
    address: z.string().openapi({ description: "渡した住所" }),
    results: z.array(GeocodeResult).openapi({
      description:
        "一致の度合いの高い順。照合できない住所と、空や長すぎる住所 (一括のとき) は空の配列",
    }),
  })
  .openapi("ForwardItem");

const GeocodeResponse = ForwardItem.extend({ source: Source }).openapi("GeocodeResponse");

const GeocodeFeatureCollection = z
  .object({
    type: z.literal("FeatureCollection"),
    query: z.object({ address: z.string(), limit: z.number() }),
    result_info: z.object({
      count: z.number(),
      limit: z.number(),
      api_version: z.string(),
      db_version: z.string(),
    }),
    features: z.array(
      z.object({
        type: z.literal("Feature"),
        geometry: z
          .object({ type: z.literal("Point"), coordinates: z.tuple([z.number(), z.number()]) })
          .nullable(),
        properties: z.object({
          matched_address: z.string(),
          matched_address_en: z.string().nullable(),
          unmatched_address: z.array(z.string()).nullable(),
          score: z.number(),
          match_level: AbrMatchLevel,
          coordinates_level: AbrCoordinatesLevel.nullable(),
          coordinates_estimated: z.boolean(),
          ids: AbrIdsSchema,
          structured_address: AbrStructuredAddress,
          ambiguous: z.boolean(),
          candidates: z.number().int(),
          codes: optional(ForwardCodes, "codes"),
          small_area_code: smallArea.optional(),
          evidence: optional(Evidence, "evidence"),
        }),
      }),
    ),
    attribution: z.array(z.string()).openapi({ description: "出典の表示" }),
  })
  .openapi("GeocodeFeatureCollection", {
    description: "format=geojson のとき。abr-geocoder の /geocode と同じ形",
  });

const API_VERSION = "0.4.0";

// 1 件ごとに市区町村の町字を読むので、市区町村がばらばらだと 100 件で CPU の上限 (30 秒) を超えた。町字の表の行グループを小さくするまでは 25 件にする
const BATCH_MAX = 25;

/** /v1/forward の include の項目の組と中身 */
const INCLUDE_DOCS: Record<(typeof INCLUDES)[number], string> = {
  match: "候補の並び順に使う一致の度合い (score)",
  structured_address: "都道府県・市区町村・町字・番号に区切った住所 (structured_address)",
  ids: "アドレス・ベース・レジストリの町字 ID などの ID (ids)",
  codes: "都道府県コード・市区町村コード・郵便番号・地域メッシュ (codes)",
  small_area: "座標が入る国勢調査の小地域コード (small_area_code)",
  evidence:
    "照合の根拠 (evidence)。座標を取った点の出典と行の鍵、住所のどこをどの区域・番号に照合したか、照合で使った段",
};

const prefectureCodeParam = z
  .string()
  .regex(/^\d{2}$/)
  .optional()
  .openapi({
    param: {
      name: "prefecture_code",
      in: "query",
      description: "都道府県コード (2 桁)。渡すと、その都道府県の結果だけを返す",
    },
    example: "25",
  });
const cityCodeParam = z
  .string()
  .regex(/^\d{5,6}$/)
  .optional()
  .openapi({
    param: {
      name: "city_code",
      in: "query",
      description:
        "全国地方公共団体コード (5 桁か 6 桁)。渡すと、その市区町村の結果だけを返す。prefecture_code より優先する",
    },
    example: "25207",
  });

/** 結果を絞る地域。市区町村コードの頭 5 桁か都道府県コード */
const areaOf = (prefecture_code?: string, city_code?: string) =>
  city_code?.slice(0, 5) ?? prefecture_code;

const limitParam = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(10))
  .optional()
  .openapi({
    param: { name: "limit", in: "query", description: "返す候補の数の上限 (1〜10、既定 1)" },
    type: "integer",
    example: 1,
  } as never);

const forwardRoute = createRoute({
  method: "get",
  path: "/v1/forward",
  summary: "住所を座標と地域コードに変換する",
  request: {
    query: z.object({
      address: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .openapi({
          param: { name: "address", in: "query", description: "住所。URL エンコードして渡す" },
          example: "東京都千代田区紀尾井町1-3",
        }),
      limit: limitParam,
      prefecture_code: prefectureCodeParam,
      city_code: cityCodeParam,
      include: includeParam(INCLUDE_DOCS),
      format: z
        .enum(["json", "geojson", "csv"])
        .optional()
        .openapi({
          param: {
            name: "format",
            in: "query",
            description:
              "json (既定)・geojson (abr-geocoder と同じ FeatureCollection)・csv (1 件 1 行、BOM 付き UTF-8。出典は X-Attribution ヘッダ)",
          },
        }),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": { schema: GeocodeResponse },
        "application/geo+json": { schema: GeocodeFeatureCollection },
        "text/csv": {
          schema: z.string().openapi({
            description: "1 件 1 行。入れ子の項目は structured_address.pref のような列にほどく",
          }),
        },
      },
      description: "照合の結果。照合できなければ results (features) が空",
    },
    400: {
      content: { "application/json": { schema: ErrorBody } },
      description: "住所が空か 100 文字を超える、またはパラメータが不正",
    },
    ...KEY_RESPONSES,
    502: {
      content: { "application/json": { schema: ErrorBody } },
      description: "住所のデータを読み込めない",
    },
  },
});

const EMPTY_RESULT: MatchedResult = {
  matched_address: "",
  unmatched_address: null,
  match_level: "unknown",
  score: 0,
  ids: emptyIDs(),
  structured_address: emptySA(),
  coordinates: null,
  machiaza: emptyMachiaza(),
};
const NO_EXTRAS: Extras = {
  postal_code: null,
  estat_small_area_code: null,
  matched_address_en: null,
};

const smallAreaOf = async (env: Env, r: MatchedResult) =>
  r.coordinates === null
    ? null
    : (await resolveAreas(r.coordinates[0], r.coordinates[1], readTileOf(env)))
        .estat_small_area_code;

/** 1 つの住所を当てて、頼まれた項目のための値も引く */
const answer = async (
  env: Env,
  address: string,
  limit: number,
  groups: ReadonlySet<Include>,
  area?: string,
  lookup?: () => Promise<Lookup>,
) => {
  const { results, postalCode, english } = await geocode(env, address, limit, area, lookup);
  const extras = await Promise.all(
    results.map(async (r): Promise<Extras> => ({
      postal_code: groups.has("codes") ? await postalCode(r) : null,
      estat_small_area_code: groups.has("small_area") ? await smallAreaOf(env, r) : null,
      matched_address_en: await english(r),
    })),
  );
  return results.map((r, i) => [r, extras[i]] as const);
};

/** 照合の記録を応答の後に送る。記録先が無ければ何もしない。送れなくても応答には響かせない */
const record = (c: Context<{ Bindings: Env }>, entries: RequestLogEntry[]) => {
  if (!c.env.REQUEST_LOG_URL) return;
  c.executionCtx.waitUntil(
    sendLog(c.env, entries).catch((e: unknown) => console.error("geocoder: log", e)),
  );
};

/** 座標を取った点の出典が source の答え */
const usesSource = (source: string) => (r: MatchedResult) => r.coordinate_source === source;
const usesIsj = usesSource("isj");
const usesEstimated = usesSource("estimated");
const usesChibanMap = usesSource("chiban_map");
const usesParcelMatch = usesSource("parcel_match");
const usesMunicipalResidence = usesSource("municipal_residential_address");

/**
 * 位置参照情報・筆の推定位置・地番図・登記所備付地図に対応した地番図・市区町村が公開した住居表示台帳を
 * 使った答えがあるときに、それぞれの出典を足す
 */
const attributionFor = (
  groups: ReadonlySet<Include>,
  isj: boolean,
  former = false,
  estimated = false,
  chibanMap = false,
  parcelMatch = false,
  municipalResidence = false,
) => [
  ABR_ATTRIBUTION,
  ...(isj ? [ISJ_ATTRIBUTION] : []),
  ...(chibanMap ? [CHIBAN_MAP_ATTRIBUTION] : []),
  ...(parcelMatch ? [PARCEL_MATCH_ATTRIBUTION] : []),
  ...(municipalResidence ? [MUNICIPAL_RESIDENCE_ATTRIBUTION] : []),
  ...(estimated ? [ESTIMATED_PARCELS_ATTRIBUTION] : []),
  ...(former ? [FORMER_CITY_ATTRIBUTION] : []),
  ...(groups.has("small_area") ? [SMALL_AREA_ATTRIBUTION] : []),
];

/** 単発と一括で共通の引数 */
type ForwardOptions = {
  limit?: number;
  include?: string;
  prefecture_code?: string;
  city_code?: string;
};

type Answered = Awaited<ReturnType<typeof answer>>;

/**
 * 1 つの住所を照合する。単発も一括もこれを通す。空や長すぎる住所は null。
 * 表を読めないときは投げる
 */
const forwardOne = async (
  env: Env,
  address: string,
  limit: number,
  groups: ReadonlySet<Include>,
  area: string | undefined,
  lookup: () => Promise<Lookup>,
): Promise<Answered | null> => {
  const r = await tryCatchAsync(() => answer(env, address, limit, groups, area, lookup));
  if (r.ok) return r.value;
  if (r.error instanceof ErrEmptyAddress || r.error instanceof ErrAddressTooLong) return null;
  throw r.error;
};

/** 照合した住所たちを応答の形にし、記録も送る。単発は 1 件、一括は住所の数だけ */
const forwardItems = async (
  c: Context<{ Bindings: Env }>,
  endpoint: string,
  addresses: readonly string[],
  options: ForwardOptions,
) => {
  const groups = parseInclude(options.include);
  if (groups === null) return { error: `include に使えるのは ${INCLUDES.join(",")} です` } as const;
  const area = areaOf(options.prefecture_code, options.city_code);
  const limit = options.limit ?? 1;
  // 1 件ずつ照合する。読む口は一括の住所で 1 つを使い回すので、同じ市区町村の行は 1 回だけ読む
  const answered = await tryCatchAsync(async () => {
    // 読む口は有効な住所が来て初めて作る (空・長すぎる住所だけなら表を読まない)
    let opened: Promise<Lookup> | undefined;
    const lookup = () => (opened ??= lookupFor(c.env));
    const out: (Answered | null)[] = [];
    for (const a of addresses) out.push(await forwardOne(c.env, a, limit, groups, area, lookup));
    return { pairs: out, version: await dataVersion(c.env) };
  });
  if (!answered.ok) return { failed: answered.error } as const;
  const { pairs, version } = answered.value;
  record(
    c,
    addresses.flatMap((a, i) =>
      pairs[i] === null
        ? []
        : [
            logEntry(
              endpoint,
              a,
              (pairs[i] ?? []).map(([r]) => r),
            ),
          ],
    ),
  );
  const flat = pairs.flatMap((p) => p ?? []);
  return {
    groups,
    limit,
    pairs,
    items: addresses.map((address, i) => ({
      address,
      results: (pairs[i] ?? []).map(([r, x]) => forwardAnswer(r, groups, x)),
    })),
    source: {
      dataset: DATASET,
      version,
      attribution: attributionFor(
        groups,
        flat.some(([r]) => usesIsj(r)),
        flat.some(([r]) => r.steps?.includes("former_city") === true),
        flat.some(([r]) => usesEstimated(r)),
        flat.some(([r]) => usesChibanMap(r)),
        flat.some(([r]) => usesParcelMatch(r)),
        flat.some(([r]) => usesMunicipalResidence(r)),
      ),
    },
  } as const;
};

app.openapi(forwardRoute, async (c) => {
  const { address, format, ...options } = c.req.valid("query");
  const out = await forwardItems(c, "forward", [address], options);
  if ("error" in out && out.error !== undefined)
    return fail(c, 400, out.error, "no-store") as never;
  if ("failed" in out) {
    console.error("geocoder: forward", out.failed);
    return fail(c, 502, "住所の表を読めませんでした", "no-store") as never;
  }
  const [answered] = out.pairs;
  if (answered === null)
    return fail(c, 400, "address を 1〜100 文字で渡してください", "no-store") as never;
  const { groups, limit, items, source } = out;
  const [{ results }] = items;
  const { version, attribution } = source;
  const headers = { "Cache-Control": "public, max-age=86400" };
  if (format === "geojson") {
    const body = {
      type: "FeatureCollection",
      query: { address, limit },
      result_info: {
        count: answered.length,
        limit,
        api_version: API_VERSION,
        db_version: version,
      },
      features: answered.map(([r, x]) => forwardFeature(r, groups, x)),
      attribution,
    };
    return c.body(JSON.stringify(body), 200, {
      ...headers,
      "Content-Type": "application/geo+json",
    }) as never;
  }
  if (format === "csv") {
    // 行が無くても列名は出す。列は頼まれた組で決まる
    const columns = csvColumns(forwardAnswer(EMPTY_RESULT, groups, NO_EXTRAS));
    return c.body(toCsv(columns, results), 200, {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      // ヘッダには日本語を書けないので、出典は URL エンコードして渡す
      "X-Attribution": attribution.map(encodeURIComponent).join(","),
    }) as never;
  }
  return c.json({ address, results, source }, 200, headers) as never;
});

app.openAPIRegistry.registerComponent("securitySchemes", "ApiKeyQuery", {
  type: "apiKey",
  in: "query",
  name: "key",
});
app.openAPIRegistry.registerComponent("securitySchemes", "ApiKeyBearer", {
  type: "http",
  scheme: "bearer",
});

app.doc31("/openapi.json", {
  openapi: "3.1.0",
  security: [{ ApiKeyQuery: [] }, { ApiKeyBearer: [] }, {}],
  info: {
    title: "Queria Geocoder",
    version: API_VERSION,
    description: [
      "日本の住所と座標・地域コードを相互に変換する API。",
      [
        "- `GET /v1/forward`: 住所 1 件を座標と地域コードに変換する",
        `- \`POST /v1/forward/batch\`: 住所を ${BATCH_MAX} 件までまとめて変換する。結果は住所ごとに \`/v1/forward\` と同じ形`,
        "- `GET /v1/forward/batch`: POST と同じ一括変換を、住所をクエリに入れて呼ぶ。DuckDB の `read_json` のように URL しか読めないツール向け",
        "- `GET /v1/reverse`: 座標から市区町村・国勢調査の小地域のコードを取得する",
        "- `GET /v1/autocomplete`: 途中まで書いた住所の続きの候補 (都道府県・市区町村・町字・番地) を返す",
        "- `GET /v1/codes/{system}/{code}`: 町字 ID・郵便番号・小地域コード・市区町村コード・3 次メッシュを、名前・代表点と他の体系のコードに変換する",
      ].join("\n"),
      "結果に含める項目は `include` で選ぶ（例: `include=ids,codes,small_area`）。既定は座標と照合の結果だけ。",
      "API キーを `key` のクエリか `Authorization: Bearer` で渡す。キーは [queria.io](https://queria.io/settings/developer-keys) でログインして発行する。ブラウザから呼ぶときは、呼び出し元の Origin をキーに登録する。呼び出しの回数の上限は、無料のキーが 1 分に 300 回・1 日 5 万回、Pro のキーが 1 分に 3,000 回、キーなしの試用が IP アドレスごとに 1 分に 10 回・1 日 100 回（一括は 1 回の呼び出しで 1 回と数える）。無料のキーで結果を公開するときは `source.attribution` の出典も表示する。",
      "`info.version` はセマンティックバージョニングで付ける。1.0.0 より前は互換性を約束しない。1.0.0 からは、応答の項目と列挙の値を消さず、意味を変えない (足すことはある。知らない項目と値は無視する)。1.0.0 より前に変えるときも変更履歴に書く。照合の結果は、データの更新と照合の改善で変わる。互換性の約束と変更履歴は [GitHub](https://github.com/queria-io/geocoder#api-の互換性) にある。",
      "概要と精度は [queria.io/geocoder](https://queria.io/geocoder)、ソースコードとセルフホストの手順は [GitHub](https://github.com/queria-io/geocoder) を参照。",
    ].join("\n\n"),
  },
});

const BATCH_RESPONSES = {
  200: {
    content: {
      "application/json": {
        schema: z
          .object({
            results: z.array(ForwardItem).openapi({
              description: "渡した住所と同じ順・同じ数。中身は /v1/forward と同じ",
            }),
            source: Source,
          })
          .openapi("BatchResponse"),
      },
    },
    description: "住所ごとに、/v1/forward と同じ results を返す。limit も同じく効く",
  },
  400: { content: { "application/json": { schema: ErrorBody } }, description: "パラメータが不正" },
  ...KEY_RESPONSES,
  502: {
    content: { "application/json": { schema: ErrorBody } },
    description: "住所のデータを読み込めない",
  },
};

const batchRoute = createRoute({
  method: "post",
  path: "/v1/forward/batch",
  summary: "住所をまとめて変換する",
  description: `住所を 1 回に ${BATCH_MAX} 件まで JSON の addresses で渡す。結果は渡した住所と同じ順・同じ数で返す。回数の上限は 1 回の呼び出しで 1 回と数える`,
  request: {
    body: {
      content: {
        "application/json": {
          schema: z
            .object({
              addresses: z.array(z.string()).min(1).max(BATCH_MAX),
              limit: z
                .number()
                .int()
                .min(1)
                .max(10)
                .optional()
                .openapi({ description: "/v1/forward と同じ。住所ごとに効く" }),
              include: z.string().optional().openapi({ description: "/v1/forward と同じ" }),
              prefecture_code: z
                .string()
                .regex(/^\d{2}$/)
                .optional()
                .openapi({ description: "/v1/forward と同じ。全部の住所に効く" }),
              city_code: z
                .string()
                .regex(/^\d{5,6}$/)
                .optional()
                .openapi({ description: "/v1/forward と同じ。全部の住所に効く" }),
            })
            .openapi("BatchRequest"),
        },
      },
    },
  },
  responses: BATCH_RESPONSES,
});

/** GET の一括。住所を address で繰り返して渡す (DuckDB の read_json や表計算から呼べる) */
const batchGetRoute = createRoute({
  method: "get",
  path: "/v1/forward/batch",
  summary: "住所をまとめて変換する (GET)",
  description: `POST と同じ一括変換を、住所をクエリに入れて呼ぶ。DuckDB の read_json のように URL しか読めないツール向けで、それ以外は POST を使う。住所は address=…&address=… と繰り返して ${BATCH_MAX} 件まで渡す。URL が長くなりすぎないよう、1 回に 10 件ほどにする。レスポンスは POST と同じ`,
  request: {
    query: z.object({
      address: z
        .preprocess(
          (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]),
          z.array(z.string()).min(1).max(BATCH_MAX),
        )
        .openapi({
          param: { name: "address", in: "query", style: "form", explode: true },
          type: "array",
          items: { type: "string" },
        } as never),
      limit: limitParam,
      include: includeParam(INCLUDE_DOCS),
      prefecture_code: prefectureCodeParam,
      city_code: cityCodeParam,
    }),
  },
  responses: BATCH_RESPONSES,
});

/** 住所をまとめて照合する。GET と POST で同じ。1 件ごとの処理は /v1/forward と同じ forwardItems */
const batch = async (
  c: Context<{ Bindings: Env }>,
  addresses: string[],
  options: ForwardOptions,
) => {
  const out = await forwardItems(c, "forward/batch", addresses, options);
  if ("error" in out && out.error !== undefined)
    return fail(c, 400, out.error, "no-store") as never;
  if ("failed" in out) {
    console.error("geocoder: batch", out.failed);
    return fail(c, 502, "住所の表を読めませんでした", "no-store") as never;
  }
  return c.json({ results: out.items, source: out.source }, 200, {
    "Cache-Control": "no-store",
  }) as never;
};

app.openapi(batchRoute, async (c) => {
  const { addresses, ...options } = c.req.valid("json");
  return (await batch(c, addresses, options)) as never;
});
app.openapi(batchGetRoute, async (c) => {
  const { address, ...options } = c.req.valid("query");
  return (await batch(c, address, options)) as never;
});

// 仕様書 (/openapi.json) を人が読める形で出す。項目の説明は手で書かず、仕様書から作る
const DOCS_HTML = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Queria Geocoder API</title>
</head>
<body>
<script id="api-reference" data-url="/openapi.json"></script>
<script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.74.0"></script>
</body>
</html>`;

app.openapi(reverseRoute, async (c) => {
  const { latitude: lat, longitude: lng, include } = c.req.valid("query");
  const groups = parseNames(include, REVERSE_INCLUDES);
  if (groups === null)
    return fail(c, 400, "include に使えるのは address・codes・parcel です", "no-store") as never;
  // 鍵は丸めた座標と境界タイルのファイル名から作る。元の URL のままだと書き方の違う同じ座標や
  // 余計なクエリで項目が割れ、タイルを向け替えても古い答えが 1 日残る
  const url = new URL(c.req.url);
  const cacheUrl = new URL(url.origin + url.pathname);
  cacheUrl.searchParams.set("latitude", String(lat));
  cacheUrl.searchParams.set("longitude", String(lng));
  cacheUrl.searchParams.set("tiles", c.env.BOUNDARY_TILES_FILE);
  cacheUrl.searchParams.set("include", [...groups].sort().join(","));
  if (groups.has("address") || groups.has("parcel")) {
    const version = await tryCatchAsync(() => dataVersion(c.env));
    if (!version.ok) {
      console.error("geocoder: reverse", version.error);
      return fail(c, 502, "住所の表を読めませんでした", "no-store");
    }
    cacheUrl.searchParams.set("data", version.value);
  }
  const cacheKey = new Request(cacheUrl, { method: "GET" });
  const cached = await caches.default.match(cacheKey);
  // 置いてあるのは下で 200 として返したものそのまま
  if (cached) return cached as never;
  const result = await tryCatchAsync(() => reverse(lat, lng, groups, c.env));
  if (!result.ok) {
    console.error("geocoder: reverse", result.error);
    return fail(c, 502, "境界タイルか住所の表を読めませんでした", "no-store");
  }
  const { body, cacheable } = result.value;
  if (!cacheable) return c.json(body, 200, { "Cache-Control": "no-store" });
  const response = c.json(body, 200, { "Cache-Control": "public, max-age=86400" });
  c.executionCtx.waitUntil(caches.default.put(cacheKey, response.clone()));
  return response;
});

/** 入力補助の候補の数の上限。法人と場所の入力補助と同じ */
const AUTOCOMPLETE_MAX = 20;

const Suggestion = z
  .object({
    address: z.string().openapi({
      description: "都道府県から書いた住所。番地は住居表示なら「○番」、地番なら「○番地」で終わる",
    }),
    level: z.enum(PUBLIC_SUGGESTION_LEVELS).openapi({
      description:
        "候補の区切り。prefecture は都道府県、city は市区町村、street_address は町字、block_number は住居表示の街区、land_number は地番の本番",
    }),
    prefecture_code: z.string().openapi({ description: "都道府県コード (2 桁)" }),
    local_government_code: z.string().nullable().openapi({
      description: "全国地方公共団体コード (6 桁、検査数字つき)。都道府県の候補は null",
    }),
    street_address_id: z.string().nullable().openapi({
      description: "アドレス・ベース・レジストリの町字 ID (7 桁)。町字と番地の候補だけ",
    }),
    street_address_code: z.string().nullable().openapi({
      description:
        "local_government_code と street_address_id をつないだ 13 桁。/v1/codes/street_address/{code} にそのまま渡せる。町字と番地の候補だけ",
    }),
    number: z.string().nullable().openapi({ description: "街区符号か地番の本番。番地の候補だけ" }),
    postal_code: z.string().nullable().openapi({
      description: "町字の郵便番号 (7 桁)。町字と番地の候補で、町字に 1 つに決まるときだけ",
    }),
    latitude: z.number().nullable().openapi({
      description: "代表点の緯度。地番は同じ本番の筆の点の平均。点が無ければ null",
    }),
    longitude: z.number().nullable().openapi({ description: "代表点の経度" }),
  })
  .openapi("Suggestion");

const autocompleteRoute = createRoute({
  method: "get",
  path: "/v1/autocomplete",
  summary: "途中まで書いた住所の続きの候補を返す",
  description: [
    "フォームの住所の入力補助向け。書いた住所の頭から、都道府県・市区町村・町字の名前と前方一致で照合し、続きの候補を返す。",
    [
      "- 都道府県・市区町村を書きかけなら、その名前で始まる都道府県と市区町村 (市区町村は人口の多い順)",
      "- 市区町村まで書いてあれば、その市区町村の町字 (町字 ID の順)",
      "- 町字まで書いてあれば、その町字と、続く番地 (住居表示の街区符号か地番の本番。数字の順)",
    ].join("\n"),
    "郡と京都の通り名は省いても照合する。全角の英数字・漢数字・「丁目」の書き方 (「1-」も含む) の違いは、照合と同じ規則で正規化する。同じ名前の市区町村が複数あるとき (都道府県を書かない府中市など) は、その市区町村を候補にする。市区町村名の無い住所 (「紀尾井町」) は、その町名を持つ市区町村を人口の多い順に補って返す。市区町村の候補が limit に足りないときも、書いたものを町名とみなして埋める。番地の後 (号・枝番・建物名) まで書いてあれば、書いた町字と番地を返す (号の候補は返さない)。駅や施設の名前は対象外。",
  ].join("\n\n"),
  request: {
    query: z.object({
      address: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .openapi({
          param: { name: "address", in: "query", description: "途中まで書いた住所" },
          example: "東京都千代田区紀尾",
        }),
      limit: z
        .string()
        .regex(/^\d+$/)
        .transform(Number)
        .pipe(z.number().int().min(1).max(AUTOCOMPLETE_MAX))
        .optional()
        .openapi({
          param: {
            name: "limit",
            in: "query",
            description: `返す候補の数の上限 (1〜${AUTOCOMPLETE_MAX}、既定 10)`,
          },
          type: "integer",
          example: 10,
        } as never),
      max_level: z
        .enum(PUBLIC_MAX_LEVELS)
        .optional()
        .openapi({
          param: {
            name: "max_level",
            in: "query",
            description:
              "候補の深さの上限。prefecture は都道府県、city は市区町村、street_address は町字まで。それより先まで書いてあれば、書いた住所を含むその階層の候補を返す (city なら「千代田区紀尾井町」に「東京都千代田区」)。省けば番地まで",
          },
          example: "city",
        }),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z
            .object({
              address: z.string().openapi({ description: "渡した住所" }),
              results: z.array(Suggestion).openapi({ description: "候補。無ければ空の配列" }),
              source: Source,
            })
            .openapi("AutocompleteResponse"),
        },
      },
      description: "候補",
    },
    400: {
      content: { "application/json": { schema: ErrorBody } },
      description: "住所が空か 100 文字を超える、または limit が不正",
    },
    ...KEY_RESPONSES,
    502: {
      content: { "application/json": { schema: ErrorBody } },
      description: "住所のデータを読み込めない",
    },
  },
});

app.openapi(autocompleteRoute, async (c) => {
  const { address, limit = 10, max_level } = c.req.valid("query");
  const answered = await tryCatchAsync(async () => ({
    version: await dataVersion(c.env),
    results: (
      await autocomplete(
        await autocompleteDeps(c.env),
        address,
        limit,
        max_level === undefined ? undefined : toInternalMaxLevel(max_level),
      )
    ).map(publicSuggestion),
  }));
  if (!answered.ok) {
    console.error("geocoder: autocomplete", answered.error);
    return fail(c, 502, "住所の表を読めませんでした", "no-store") as never;
  }
  const { version, results } = answered.value;
  return c.json(
    { address, results, source: { dataset: DATASET, version, attribution: [ABR_ATTRIBUTION] } },
    200,
    {
      "Cache-Control": "public, max-age=86400",
    },
  ) as never;
});

const CODES_PARAM_ERROR = `体系は ${PUBLIC_SYSTEMS.join("・")} のどれかで渡してください`;

/** 体系ごとのコードの書き方。仕様書と 400 のメッセージに使う */
const CODE_FORMATS: Record<PublicSystem, string> = {
  street_address:
    "町字のコード。全国地方公共団体コード (6 桁) とアドレス・ベース・レジストリの町字 ID (7 桁) をつないだ 13 桁",
  postal_code: "郵便番号 (7 桁。ハイフン入りの 8 文字も受ける)",
  small_area: "国勢調査の小地域コード (9 桁、内訳区画は 11 桁)",
  city: "全国地方公共団体コード (5 桁か、検査数字つきの 6 桁)",
  mesh_1km: "標準地域メッシュ (3 次、8 桁)",
};

const RelatedCode = z
  .object({
    code: z.string(),
    name: z.string().nullable().openapi({
      description: "都道府県から書いた名前。町字と小地域だけ。郵便番号とメッシュは null",
    }),
    latitude: z.number().nullable().openapi({
      description: "代表点の緯度。町字と小地域は代表点、メッシュは中心。郵便番号は null",
    }),
    longitude: z.number().nullable().openapi({ description: "代表点の経度" }),
    share: z.number().nullable().openapi({
      description:
        "渡したコードの区域のうち、このコードの区域に入る割合 (0〜1、面積か、町字と小地域の対応の種類から)。分からなければ null",
    }),
  })
  .openapi("RelatedCode");

const NamedCity = z
  .object({
    local_government_code: z
      .string()
      .openapi({ description: "全国地方公共団体コード (6 桁、検査数字つき)" }),
    name: z.string().openapi({ description: "都道府県から書いた名前" }),
  })
  .openapi("NamedCity");

const CityHistory = z
  .object({
    valid_from: z.string().nullable().openapi({
      description:
        "コードが使われ始めた日 (YYYY-MM-DD)。1970-04-01 は収録の始まりで、それより前から使われていたコードを含む",
    }),
    valid_to: z.string().nullable().openapi({
      description:
        "コードが使われなくなった日 (廃置分合等の施行日、この日を含まない)。今も使われていれば null",
    }),
    current: NamedCity.nullable().openapi({
      description:
        "区域を引き継いだ今の市区町村。今も使われているコードは自分自身。政令指定都市の区は市。区域が複数の市区町村に分かれたコードは null",
    }),
    former: z.array(NamedCity.extend({ valid_to: z.string().nullable() })).openapi({
      description: "合併・編入でこの市区町村が区域を引き継いだ、今は使われていないコード",
    }),
  })
  .openapi("CityHistory");

const CodeResult = z
  .object({
    system: z.enum(PUBLIC_SYSTEMS),
    code: z.string().openapi({ description: "渡したコード (郵便番号はハイフンを外したもの)" }),
    name: z.string().nullable().openapi({
      description: "都道府県から書いた名前。町字・小地域・市区町村だけ。郵便番号とメッシュは null",
    }),
    latitude: z.number().nullable().openapi({
      description: "代表点の緯度。メッシュは中心。郵便番号は null",
    }),
    longitude: z.number().nullable().openapi({ description: "代表点の経度" }),
    prefecture_code: z.string().nullable().openapi({
      description:
        "都道府県コード (2 桁)。郵便番号とメッシュは、対応する町字がすべて同じ都道府県にあるときだけ",
    }),
    city_code: z.string().nullable().openapi({
      description:
        "全国地方公共団体コードの頭 5 桁。郵便番号とメッシュは、対応する町字がすべて同じ市区町村にあるときだけ",
    }),
    local_government_code: z
      .string()
      .nullable()
      .openapi({ description: "全国地方公共団体コード (6 桁、検査数字つき)" }),
    related: z
      .object(Object.fromEntries(PUBLIC_LINKED.map((s) => [s, z.array(RelatedCode)])))
      .openapi({
        description:
          "区域が重なる他の体系のコード。体系ごとに割合の大きい順。渡した体系と同じ体系と、市区町村を渡したときはすべて空の配列",
      }),
    history: CityHistory.nullable().openapi({
      description: "市区町村を渡したときだけ、コードの履歴と引き継ぎ先。それ以外の体系は null",
    }),
    source: Source,
  })
  .openapi("CodeResult");

const codesRoute = createRoute({
  method: "get",
  path: "/v1/codes/{system}/{code}",
  summary: "地域コードを他の体系のコードに変換する",
  description: [
    "町字 ID・郵便番号・小地域コード・市区町村コード・3 次メッシュのどれか 1 つを渡すと、名前と代表点、区域が重なる他の体系のコードを返す。",
    PUBLIC_SYSTEMS.map((s) => `- ${s}: ${CODE_FORMATS[s]}`).join("\n"),
    "対応は japan_address_code の対応表 (町字と小地域・郵便番号・3 次メッシュ、小地域と 3 次メッシュ) をそのまま引く。郵便番号は、ABR の町字マスタの番号と、町域名が一致したか町域が細分されていて全部同じ番号のものだけを使う。郵便番号と小地域・3 次メッシュは直接の対応表が無いので、町字を経由した組を返す (share は null)。町字のコードは /v1/forward の ids.street_address_code と /v1/autocomplete の street_address_code をそのまま渡せる。",
    "市区町村は名前と代表点と、コードの履歴 (history) を返す。1970 年 4 月以降に合併などで使われなくなったコードも引け、区域を引き継いだ今の市区町村が history.current に入る (代表点は null)",
  ].join("\n\n"),
  request: {
    params: z.object({
      system: z
        .enum(PUBLIC_SYSTEMS)
        .openapi({ param: { name: "system", in: "path" }, example: "postal_code" }),
      code: z.string().openapi({ param: { name: "code", in: "path" }, example: "1020094" }),
    }),
  },
  responses: {
    200: { content: { "application/json": { schema: CodeResult } }, description: "変換の結果" },
    400: {
      content: { "application/json": { schema: ErrorBody } },
      description: "体系が無いか、コードの形が体系と合わない",
    },
    404: {
      content: { "application/json": { schema: ErrorBody } },
      description: "コードがデータに無い",
    },
    ...KEY_RESPONSES,
    502: {
      content: { "application/json": { schema: ErrorBody } },
      description: "コードの対応表を読み込めない",
    },
  },
});

/** 結果に使ったデータの出典。小地域と郵便番号は、その体系が結果に入るときだけ */
const codesAttribution = (systems: ReadonlySet<string>) => [
  ABR_ATTRIBUTION,
  ...(systems.has("city_history") ? [CITY_HISTORY_ATTRIBUTION] : []),
  ...(systems.has("small_area") ? [SMALL_AREA_ATTRIBUTION] : []),
  ...(systems.has("postal_code") ? [POSTAL_ATTRIBUTION] : []),
];

app.openapi(codesRoute, async (c) => {
  const { system, code: raw } = c.req.valid("param");
  // /v1/codes/city/current は POST だけの口。GET はコードの形の誤りではなく 405 で返す
  if (system === "city" && raw === "current") return methodNotAllowed(c, "POST") as never;
  const code = normalizeCode(toInternalSystem(system), raw);
  if (code === null)
    return fail(
      c,
      400,
      `${system} は ${CODE_FORMATS[system]} で渡してください`,
      "no-store",
    ) as never;
  const answered = await tryCatchAsync(async () => {
    const version = await dataVersion(c.env);
    return {
      version,
      found: await lookupCode(await codeDeps(c.env), toInternalSystem(system), code),
    };
  });
  if (!answered.ok) {
    console.error("geocoder: codes", answered.error);
    const error =
      answered.error instanceof ErrNoCodeTables
        ? "コードの対応表がまだ公開されていません"
        : "コードの対応表を読めませんでした";
    return fail(c, 502, error, "no-store") as never;
  }
  const { version, found } = answered.value;
  if (found === null)
    return fail(
      c,
      404,
      `${system} の ${code} はデータにありません`,
      "public, max-age=3600",
    ) as never;
  const systems = new Set<string>([
    found.system,
    ...LINKED.filter((s) => found.related[s].length > 0),
    ...(found.history === null ? [] : ["city_history"]),
  ]);
  return c.json(
    {
      ...publicCode(found),
      source: { dataset: DATASET, version, attribution: codesAttribution(systems) },
    },
    200,
    {
      "Cache-Control": "public, max-age=86400",
    },
  ) as never;
});

const REGROUP_MAX = 10_000;

const regroupRoute = createRoute({
  method: "post",
  path: "/v1/codes/city/current",
  summary: "旧市区町村の値を今の市区町村の合計に組み替える",
  description: [
    `市区町村コードごとの値を、今の市区町村ごとの合計にする。合併前の年の統計を今の市区町村で比べるのに使う。1 回に ${REGROUP_MAX} 行、values の項目は全部の行で合わせて ${MAX_KEYS} 種類まで。回数の上限は 1 回の呼び出しで 1 回と数える。`,
    "- コードは 1970 年 4 月以降の全国地方公共団体コード (5 桁か、検査数字つきの 6 桁)。今も使われているコードはそのまま、合併・編入で使われなくなったコードは区域を引き継いだ今の市区町村に合算する",
    "- 結果は市区町村の単位 (政令指定都市は市) で返す。区の値は市に合算する。政令指定都市とその区を両方渡すと二重に数えるので 400 を返す",
    "- 値は合算できる量 (人口・世帯数・件数・金額) だけを渡す。率や平均は、分子と分母を別の項目で渡して、組み替えた後に割る",
    "- 合算する行のどれかで値が null か項目が無ければ、その市区町村のその項目は null にする",
    "- データに無いコード (reason: unknown) と、区域が複数の市区町村に分かれて引き継ぎ先が 1 つに決まらないコード (reason: split) は unallocated に返し、どの市区町村にも合算しない",
    "- 区域の一部だけが別の市区町村へ移った境界変更は反映しない。コードごとの引き継ぎ先は GET /v1/codes/city/{code} の history で確認できる",
  ].join("\n"),
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z
            .object({
              rows: z
                .array(
                  z.object({
                    code: z.string().openapi({ example: "052019" }),
                    values: z
                      .record(z.string(), z.number().nullable())
                      .openapi({ example: { population: 1000, households: 400 } }),
                  }),
                )
                .min(1)
                .max(REGROUP_MAX),
            })
            .openapi("RegroupRequest"),
        },
      },
    },
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z
            .object({
              rows: z
                .array(
                  NamedCity.extend({
                    values: z.record(z.string(), z.number().nullable()),
                    from: z.array(z.string()).openapi({
                      description: "この市区町村に合算したコード (6 桁)",
                    }),
                  }),
                )
                .openapi({ description: "今の市区町村ごとの合計。コードの順" }),
              unallocated: z
                .array(
                  z.object({
                    code: z.string().openapi({ description: "渡したコード" }),
                    reason: z.enum(["unknown", "split"]).openapi({
                      description:
                        "unknown: データに無いコード。split: 区域が複数の市区町村に分かれたコード",
                    }),
                  }),
                )
                .openapi({ description: "どの市区町村にも合算しなかった行" }),
              source: Source,
            })
            .openapi("RegroupResponse"),
        },
      },
      description: "組み替えた結果",
    },
    400: {
      content: { "application/json": { schema: ErrorBody } },
      description:
        "コードの形が合わないか、同じ市区町村を 2 度、または政令指定都市とその区を両方渡した",
    },
    ...KEY_RESPONSES,
    502: {
      content: { "application/json": { schema: ErrorBody } },
      description: "市区町村コードの履歴を読み込めない",
    },
  },
});

app.openapi(regroupRoute, async (c) => {
  const { rows } = c.req.valid("json");
  const loaded = await tryCatchAsync(async () => ({
    version: await dataVersion(c.env),
    history: await cityHistoryOf(c.env),
  }));
  if (!loaded.ok) {
    console.error("geocoder: codes/city/current", loaded.error);
    const error =
      loaded.error instanceof ErrNoCodeTables
        ? "市区町村コードの履歴がまだ公開されていません"
        : "市区町村コードの履歴を読めませんでした";
    return fail(c, 502, error, "no-store") as never;
  }
  const out = regroup(loaded.value.history, rows);
  if (!out.ok) return fail(c, 400, out.error, "no-store") as never;
  return c.json(
    {
      rows: out.rows.map(({ lg_code, ...r }) => ({ local_government_code: lg_code, ...r })),
      unallocated: out.unallocated,
      source: {
        dataset: DATASET,
        version: loaded.value.version,
        attribution: [CITY_HISTORY_ATTRIBUTION],
      },
    },
    200,
    { "Cache-Control": "no-store" },
  ) as never;
});

// ここは API と仕様書だけ。/ は仕様書を見せる
app.get("/", (c) => c.redirect("/docs", 302));
app.get("/docs", (c) => c.html(DOCS_HTML, 200, { "Cache-Control": "public, max-age=3600" }));

app.all("/v1/autocomplete", (c) => methodNotAllowed(c, "GET"));
app.all("/v1/codes/city/current", (c) => methodNotAllowed(c, "POST"));
app.all("/v1/codes/*", (c) => methodNotAllowed(c, "GET"));
app.all("/v1/reverse", (c) => methodNotAllowed(c, "GET"));
app.all("/v1/forward", (c) => methodNotAllowed(c, "GET"));
app.all("/v1/forward/batch", (c) => methodNotAllowed(c, "GET, POST"));
app.notFound((c) => fail(c, 404, "このパスはありません", "no-store"));

/**
 * 入口が受ける env。表は DATA_URL (data.queria.io) を、data-gateway へのサービスバインディング (GATEWAY、
 * entrypoint は Internal) で読む。同じゾーンの Worker からは data.queria.io を fetch で読めない。
 * 手元の開発 (cloudflare.config.ts の development) は GATEWAY を置かず、DATA_URL を公開の URL として読む。
 * セルフホスト (self-host) は DATA_URL を置かず、DATA (自分の R2) に置いた表を読む。
 * テストは DATA_URL を置かず、DATA (手元の R2) に置いた表を読む
 */
type EntryEnv = Omit<Env, "DATA" | "BUCKET"> & {
  DATA?: R2Bucket;
  DATA_URL?: string;
  GATEWAY?: Fetcher;
  /** Queria の API トークン (任意、secret)。公開の URL から読むときに名乗り、data.queria.io の上限をトークンごとにする */
  QUERIA_TOKEN?: string;
  BUCKET?: R2Bucket;
  /** 境界タイル (boundaries/…) を R2 の BUCKET でなく URL から読むとき (cloudflare.config.ts の development と bench) */
  ASSETS_URL?: string;
};

const dataOf = (env: EntryEnv): R2Bucket => {
  if (env.DATA_URL) {
    const gateway = env.GATEWAY;
    return httpBucket(
      env.DATA_URL,
      gateway
        ? { fetch: (input, init) => gateway.fetch(input, init) }
        : { token: env.QUERIA_TOKEN },
    );
  }
  if (env.DATA) return env.DATA;
  throw new Error("DATA_URL is not set");
};

const bucketOf = (env: EntryEnv): R2Bucket => {
  if (env.ASSETS_URL) return httpBucket(env.ASSETS_URL);
  if (env.BUCKET) return env.BUCKET;
  throw new Error("BUCKET is not bound");
};

const handle = (request: Request, env: EntryEnv, ctx: ExecutionContext) =>
  app.fetch(
    request,
    {
      ...env,
      DATA: dataOf(env),
      // data.queria.io から読むときだけ、読んだものを拠点の Cache API に置く (テストは手元の R2 を読み、置かない)
      ...(env.DATA_URL ? { CACHE: caches.default } : {}),
      BUCKET: bucketOf(env),
      waitUntil: (p: Promise<unknown>) => ctx.waitUntil(p),
    },
    ctx,
  );

export default { fetch: handle } satisfies ExportedHandler<EntryEnv>;

/**
 * Queria の Worker (places-search の住所の候補) が service binding (entrypoint: "Internal") で呼ぶ口。
 * 呼んだ側が自分の入口でキーを照合して数えているので、ここではキーを照合しない。
 * service binding は同じ Cloudflare のアカウントの Worker からしか呼べない
 */
export class Internal extends WorkerEntrypoint<EntryEnv> {
  override fetch(request: Request) {
    return handle(request, { ...this.env, KEYS: undefined }, this.ctx);
  }
}
