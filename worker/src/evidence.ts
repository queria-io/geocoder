// 照合の根拠 (include=evidence)。座標を取った点の出典と行の鍵、住所のどこをどの区域・番号に照合したか、
// 上流 (abr-geocoder) の照合の後に使った段を返す。段の名前は API の値なので、増やすときは STEPS と仕様書に足し、
// 名前は変えない
import type { MatchedResult } from "./model/model";
import type { Located } from "./locate/locate";

/** 上流の照合の後に使った段。並びは使った順 */
export const STEPS = {
  former_city: "旧市区町村名を今の市区町村名に読み替えた",
  renamed_ward: "浜松市の旧区名を今の区名に読み替えた",
  city_inferred:
    "市区町村名の無い住所で、町名から市区町村を推定した (同じ町名の市区町村が複数なら candidates が 2 以上)",
  ward_inferred: "政令市の市名を省いて区から書いた住所で、市名を補った",
  kyoto_street_skipped:
    "市区町村名の無い住所で、町名の前の文字 (京都の通り名など) を読み飛ばして町名を引いた",
  name_skipped:
    "都道府県・郡・市区町村名の間の、名前に無い文字を読み飛ばした (「兵庫県戸市東灘区」の「戸市」)",
  oaza_omitted:
    "大字を省いた丁目の住所で、大字を補った (照合の索引の無いデータだけ。索引があれば区域と番号は索引で引き直す)",
  aza_skipped:
    "ABR に無い小字の名前を外して、大字と番号で照合した (照合の索引の無いデータだけ。索引があれば区域と番号は索引で引き直す)",
  number_tail:
    "番号の書き方 (「28街区28号」など) や番号の後ろの建物名を読み替えて照合した (照合の索引の無いデータだけ。索引があれば区域と番号は索引で引き直す)",
  partway: "住所の頭からは区域に照合できず、途中から区域を読んだ",
  text_skipped: "区域と番号の間の、索引に無い文字を読み飛ばした (skipped)",
  prefix_dropped: "番号の頭の甲乙丙丁を外した番号の点を使った",
  prefix_added:
    "甲乙丙丁が書かれていない番号に、甲乙丙丁を付けた番号の点を使った (候補が複数なら candidates が 2 以上)",
} as const;
export type Step = keyof typeof STEPS;

/** 座標を取った点の出典と、その行の鍵 */
export type EvidencePoint = {
  /** Queria のデータセット。address_br はアドレス・ベース・レジストリ、nlftp は国土数値情報・位置参照情報 */
  dataset: "address_br" | "nlftp" | null;
  /** 点の種類 */
  point_type:
    | "rsdt"
    | "block"
    | "parcel"
    | "parcel_parent"
    | "history"
    | "machiaza"
    | "machiaza_derived"
    | "city"
    | "pref";
  /** 同じ住所に点が複数あるときの優先順位 (小さいほど先)。町字・市区町村の代表点は null */
  rank: number | null;
  keys: {
    lg_code: string | null;
    machiaza_id: string | null;
    blk_id: string | null;
    rsdt_id: string | null;
    rsdt2_id: string | null;
    prc_id: string | null;
    /** 照合した番号 (「3-1」) */
    number: string | null;
  };
};

/** 点の行の鍵がすべて null の形 */
export const NO_KEYS: EvidencePoint["keys"] = {
  lg_code: null,
  machiaza_id: null,
  blk_id: null,
  rsdt_id: null,
  rsdt2_id: null,
  prc_id: null,
  number: null,
};

/** 住所のどこをどの区域・番号に照合したか */
export type EvidenceMatched = {
  /** 照合した区域の名前 (照合の索引の表記) */
  area: string | null;
  /** 照合した番号 (「3-1」) */
  number: string | null;
  /** 区域と番号の間で読み飛ばした文字 (正規化した表記) */
  skipped: string | null;
};

export type Evidence = { point: EvidencePoint | null; matched: EvidenceMatched; steps: Step[] };

/** 段を足す。同じ段は 1 回だけ */
export const withStep = (r: MatchedResult, step: Step): MatchedResult =>
  r.steps?.includes(step) ? r : { ...r, steps: [...(r.steps ?? []), step] };

/**
 * 上流の答えの区域と番号を当て直す段。照合の索引で区域・番号・座標を住所から引き直すと、これらの段の結果は
 * 使われないので、引き直したら steps から外す
 */
const RECHECKED: readonly Step[] = ["oaza_omitted", "aza_skipped", "number_tail"];

/** 照合の索引で引き直したときに残す段 */
export const keptSteps = (steps: readonly Step[] | undefined): Step[] =>
  (steps ?? []).filter((s) => !RECHECKED.includes(s));

/** 段を使ったか (結果が変わったか) で足す */
export const stepIf = (before: MatchedResult, after: MatchedResult, step: Step): MatchedResult =>
  after === before ? after : withStep({ ...after, steps: before.steps }, step);

/** 区域の照合 (locate) で使った段 */
export const locateSteps = (found: Located): Step[] => [
  ...(found.via.start > 0 ? (["partway"] as const) : []),
  ...(found.via.skipped !== "" ? (["text_skipped"] as const) : []),
  ...(found.via.dropped ? (["prefix_dropped"] as const) : []),
  ...(found.via.added ? (["prefix_added"] as const) : []),
];

/** 番号の点の種類 (point_priority の point_type) */
const NUMBER_POINT_TYPES = ["rsdt", "block", "parcel", "parcel_parent", "history"] as const;

/** 番号の点の出典 (point_priority の source) ごとのデータセット */
const DATASETS: Partial<Record<string, "address_br" | "nlftp">> = {
  abr: "address_br",
  isj: "nlftp",
};

/** 区域の照合で取った点の出典 */
export const pointOf = (
  found: Located,
  lgCode: string,
  machiazaId: string | null,
): EvidencePoint | null => {
  // 点の無い地番は親の番号の点を使ったので、点の出典は親の番号の点にする
  const n = found.number?.parent ?? found.number;
  const keys = {
    lg_code: lgCode,
    // 親の番号の点は、親の番号の行の町字で引く (区域の名前が同じ別の町字の行のこともある)
    machiaza_id:
      machiazaId === null || found.number?.parent === undefined
        ? machiazaId
        : (n?.machiazaId ?? machiazaId),
    blk_id: n?.ids?.blk_id ?? null,
    rsdt_id: n?.ids?.rsdt_id ?? null,
    rsdt2_id: n?.ids?.rsdt2_id ?? null,
    prc_id: n?.ids?.prc_id ?? null,
    number: n === null ? null : n.parts.join("-"),
  };
  if (n === null)
    return {
      // 町字に自前の代表点が無いときは、上位の町字の点や下の点の平均などから求めた点で、出典は 1 つに決まらない
      dataset: found.via.own === false ? null : "address_br",
      point_type: found.via.own === false ? "machiaza_derived" : "machiaza",
      rank: null,
      keys,
    };
  // 親の番号の地番の点は親番の点として示す。位置参照情報の過去のバージョンの点 (history) などはその種類のまま
  const own = NUMBER_POINT_TYPES.find((t) => t === n.pointType);
  const pointType = found.number?.parent !== undefined && own === "parcel" ? "parcel_parent" : own;
  const dataset = DATASETS[n.source];
  // point_priority に新しい種類や出典を足したら、ここと EvidencePoint・仕様書にも足す。足すまでは出典を示さない
  if (pointType === undefined || dataset === undefined) return null;
  return { dataset, point_type: pointType, rank: n.rank, keys };
};

/** 市区町村の代表点 */
export const cityPoint = (lgCode: string): EvidencePoint => ({
  dataset: "address_br",
  point_type: "city",
  rank: null,
  keys: { ...NO_KEYS, lg_code: lgCode },
});

/** 都道府県の代表点 */
export const prefPoint = (lgCode: string): EvidencePoint => ({
  dataset: "address_br",
  point_type: "pref",
  rank: null,
  keys: { ...NO_KEYS, lg_code: lgCode },
});

export const evidenceOf = (r: MatchedResult): Evidence => ({
  point: r.evidence_point ?? null,
  matched: r.evidence_matched ?? { area: null, number: null, skipped: null },
  steps: r.steps ?? [],
});
