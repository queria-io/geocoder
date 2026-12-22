// 市区町村コードの履歴 (直下のデータセットの city_history)。1970 年 4 月以降のコードと、その区域を引き継いだ今の市区町村。
// /v1/codes/city で旧市区町村のコードを引くのと、旧市区町村の統計を今の市区町村の合計に組み替える
// (/v1/codes/city/current) のに使う。引き継ぎ先は表に列として作ってあり、ここでは引いて合算するだけにする
import { lgCodeOf } from "./answer";

export type CityHistoryRow = {
  lg_code: string;
  pref_name: string;
  parent_name: string | null;
  name: string;
  area_kind: string;
  valid_from: unknown;
  valid_to: unknown;
  current_lg_code: string | null;
};

export const CITY_HISTORY_COLUMNS = [
  "lg_code",
  "pref_name",
  "parent_name",
  "name",
  "area_kind",
  "valid_from",
  "valid_to",
  "current_lg_code",
];

export type CityHistory = ReadonlyMap<string, CityHistoryRow>;

export const cityHistory = (rows: readonly CityHistoryRow[]): CityHistory =>
  new Map(rows.map((r) => [r.lg_code, r]));

/** Parquet の DATE は Date か日数で来る。YYYY-MM-DD にする */
const day = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") return new Date(v * 86_400_000).toISOString().slice(0, 10);
  return String(v).slice(0, 10);
};

export const historyName = (r: CityHistoryRow) => r.pref_name + (r.parent_name ?? "") + r.name;

type Named = { lg_code: string; name: string };

const named = (h: CityHistory, lgCode: string | null): Named | null => {
  const r = lgCode === null ? undefined : h.get(lgCode);
  return r ? { lg_code: r.lg_code, name: historyName(r) } : null;
};

export type CityHistoryAnswer = {
  valid_from: string | null;
  valid_to: string | null;
  current: Named | null;
  former: (Named & { valid_to: string | null })[];
};

/** 6 桁のコードの履歴。former は、今は使われておらず、区域をこの市区町村が引き継いだコード */
export const historyOf = (h: CityHistory, lgCode: string): CityHistoryAnswer | null => {
  const r = h.get(lgCode);
  if (!r) return null;
  const former = [...h.values()]
    .filter((x) => x.current_lg_code === lgCode && x.lg_code !== lgCode && day(x.valid_to) !== null)
    .map((x) => ({ lg_code: x.lg_code, name: historyName(x), valid_to: day(x.valid_to) }))
    .sort((a, b) => (a.lg_code < b.lg_code ? -1 : 1));
  return {
    valid_from: day(r.valid_from),
    valid_to: day(r.valid_to),
    current: named(h, r.current_lg_code),
    former,
  };
};

/** 5 桁なら検査数字を付ける。形が合わなければ null */
export const cityCode = (code: string): string | null =>
  /^\d{5}$/.test(code) ? lgCodeOf(code) : /^\d{6}$/.test(code) ? code : null;

/** 1 回で合算する項目の種類の上限。結果の大きさは市区町村の数とこの数の積になる */
export const MAX_KEYS = 50;

export type RegroupInput = { code: string; values: Record<string, number | null> };

export type RegroupRow = {
  lg_code: string;
  name: string;
  values: Record<string, number | null>;
  from: string[];
};

export type Unallocated = { code: string; reason: "unknown" | "split" };

export type Regrouped =
  | { ok: true; rows: RegroupRow[]; unallocated: Unallocated[] }
  | { ok: false; error: string };

/**
 * 市区町村ごとの値を、今の市区町村ごとの合計にする。値は合算できる量 (人口・件数・金額) だけを渡す。
 * 合算する行のどれかで値が無ければ (null か項目が無い)、その市区町村のその項目は null にする (一部だけの合計を返さない)。
 * データに無いコードと、区域が分かれて引き継ぎ先が 1 つに決まらないコードは unallocated に返す
 */
export const regroup = (h: CityHistory, input: readonly RegroupInput[]): Regrouped => {
  const seen = new Set<string>();
  const unallocated: Unallocated[] = [];
  const targets = new Map<string, { rows: RegroupInput[]; from: string[]; kinds: Set<string> }>();
  for (const row of input) {
    const lgCode = cityCode(row.code);
    if (lgCode === null) return { ok: false, error: `code must be 5 or 6 digits: ${row.code}` };
    if (seen.has(lgCode)) return { ok: false, error: `The same city is passed twice: ${lgCode}` };
    seen.add(lgCode);
    const r = h.get(lgCode);
    if (!r) {
      unallocated.push({ code: row.code, reason: "unknown" });
      continue;
    }
    if (r.current_lg_code === null) {
      unallocated.push({ code: row.code, reason: "split" });
      continue;
    }
    const t = targets.get(r.current_lg_code) ?? { rows: [], from: [], kinds: new Set<string>() };
    t.rows.push(row);
    t.from.push(lgCode);
    t.kinds.add(r.area_kind);
    targets.set(r.current_lg_code, t);
  }
  const mixed = [...targets].find(([, t]) => t.kinds.has("designated_city") && t.kinds.has("ward"));
  if (mixed)
    return {
      ok: false,
      error: `Pass either a designated city or its wards, not both (${mixed[0]})`,
    };
  const keys = [...new Set(input.flatMap((r) => Object.keys(r.values)))];
  if (keys.length > MAX_KEYS)
    return {
      ok: false,
      error: `values may have at most ${MAX_KEYS} keys across all rows`,
    };
  const rows = [...targets]
    .map(([lgCode, t]) => ({
      lg_code: lgCode,
      name: named(h, lgCode)?.name ?? "",
      values: Object.fromEntries(
        keys.map((k) => {
          // 項目が無い行は null と同じに扱う。constructor などの名前で Object.prototype の値を拾わない
          const vs = t.rows.map((r) => (Object.hasOwn(r.values, k) ? r.values[k] : null));
          return [k, vs.some((v) => v === null || v === undefined) ? null : sum(vs as number[])];
        }),
      ),
      from: t.from.sort(),
    }))
    .sort((a, b) => (a.lg_code < b.lg_code ? -1 : 1));
  return { ok: true, rows, unallocated };
};

const sum = (vs: readonly number[]) => vs.reduce((a, b) => a + b, 0);
