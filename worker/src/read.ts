// 住所を名前の木で読む。木は 都道府県 > 郡 > 市 > 区 > 区域 (大字・丁目・小字) > 番号。規則は次の 4 つだけ:
//   1. 住所と木の名前の両方に同じ正規化 (locate/norm.ts) を当て、文字列の一致で引く
//   2. 住所を頭から読み、木を上から下へたどる。どの階層も省いてよい (省いた上の階層は下の名前から決まる)。
//      旧市区町村名・旧区名は今の市区町村の別名として木に載せる
//   3. 木に無い文字は読み飛ばしてよい。今の都道府県・郡・市区町村の名前を含む文字は読み飛ばさない。
//      市区町村が決まらないときに町名から探す市区町村では、これらの名前の途中までを町名と読まない (「青森県」の「青森」)
//   4. 読み方が複数あれば、一致した文字数の多いもの、読み飛ばしの少ないもの、細かい階層まで読めたもの、旧市区町村名の読み替えを
//      しないもの (「新宮町市野保」は旧新宮町の「市野保」より、町字「新宮町市野保」と読む)、点の優先順の高いもの、
//      人口の多い市区町村の順に採る。一致した文字数・読み飛ばし・階層が同じで市区町村だけが違う読み方は、全部を候補として
//      人口の多い順に返す (点の優先順は出典の違いで、住所がどの市区町村を指すかは決めない)
import { emptyIDs, emptyMachiaza, emptySA, formatAddress, type MatchedResult } from "./address";
import type { CityResult } from "./repository/types";
import type { Located } from "./locate/locate";
import { norm } from "./locate/norm";
import { keysOf, MAX_LIMIT, townNameOf, type TownNameRow } from "./names";
import type { FormerCityRow } from "./names";
import { RENAMED_WARDS } from "./names";
import type { Step } from "./evidence";

/** 木の名前 1 つが指す市区町村 (区のある市は区)。alt は名前の後ろを読まずに残す長さ (旧町村名は町字名の頭に残る) */
type Node = { codes: ReadonlySet<string>; alt: number[] };

export type Tree = {
  names: ReadonlyMap<string, Node>;
  /** 今の都道府県・郡・市区町村の名前 (読み飛ばさない名前) と、その名前の市区町村 */
  current: ReadonlyMap<string, ReadonlySet<string>>;
  /** 浜松市の旧区名 */
  renamed: ReadonlySet<string>;
  longest: number;
  cities: ReadonlyMap<string, CityResult>;
  /** 政令市の区のコード → 市の行 (区を書かない住所を市まで読んだときに返す) */
  designated: ReadonlyMap<string, CityResult>;
};

const add = (m: Map<string, Node>, name: string | null, codes: readonly string[], alt = 0) => {
  const k = norm(name);
  if (k === "" || codes.length === 0) return;
  const prev = m.get(k);
  const alts = alt > 0 ? [alt] : [];
  m.set(
    k,
    prev
      ? {
          codes: new Set([...prev.codes, ...codes]),
          alt: [...new Set([...prev.alt, ...alts])],
        }
      : { codes: new Set(codes), alt: alts },
  );
};

/** 市区町村の表と旧市区町村名の表から木の名前を作る。区のある市の行 (区の無い行) は区に置き換える */
export const treeOf = (
  cities: readonly CityResult[],
  formers: readonly Pick<FormerCityRow, "name" | "town_prefix" | "lg_code">[],
): Tree => {
  const withWards = new Set(cities.filter((c) => c.ward).map((c) => c.pref + c.city));
  const leaves = cities.filter((c) => c.ward || !withWards.has(c.pref + c.city));
  const parents = new Map(
    cities
      .filter((c) => !c.ward && withWards.has(c.pref + c.city))
      .map((c) => [c.pref + c.city, c]),
  );
  const codesBy = (key: (c: CityResult) => string | null) =>
    Map.groupBy(
      leaves.filter((c) => key(c)),
      (c) => key(c) as string,
    );
  const m = new Map<string, Node>();
  for (const [k, cs] of codesBy((c) => c.pref))
    add(
      m,
      k,
      cs.map((c) => c.lgCode),
    );
  for (const [k, cs] of codesBy((c) => c.county))
    add(
      m,
      k,
      cs.map((c) => c.lgCode),
    );
  for (const [k, cs] of codesBy((c) => c.city))
    add(
      m,
      k,
      cs.map((c) => c.lgCode),
    );
  for (const [k, cs] of codesBy((c) => c.ward))
    add(
      m,
      k,
      cs.map((c) => c.lgCode),
    );
  const current = new Map([...m].map(([k, node]) => [k, node.codes]));
  const byCode = new Map(leaves.map((c) => [c.lgCode, c]));
  // 旧市区町村名は 3 万行。同じ名前が続くので、長さは名前ごとに 1 回だけ数える
  const lengths = new Map<string, number>();
  const lengthOf = (name: string) => {
    const length = lengths.get(name) ?? norm(name).length;
    lengths.set(name, length);
    return length;
  };
  for (const f of formers)
    add(m, f.name, byCode.has(f.lg_code) ? [f.lg_code] : [], lengthOf(f.town_prefix));
  for (const [old, now] of RENAMED_WARDS)
    add(
      m,
      old,
      leaves.filter((c) => now.includes(c.city + (c.ward ?? ""))).map((c) => c.lgCode),
    );
  return {
    names: m,
    current,
    renamed: new Set([...RENAMED_WARDS.keys()].map((old) => norm(old))),
    longest: Math.max(...[...m.keys()].map((k) => k.length)),
    cities: byCode,
    designated: new Map(
      leaves.flatMap((c) => {
        const p = c.ward ? parents.get(c.pref + c.city) : undefined;
        return p ? [[c.lgCode, p] as const] : [];
      }),
    ),
  };
};

/** s の from から to までの文字に掛かる、今の都道府県・郡・市区町村の名前があるか (読み飛ばしてよいかの判定) */
const named = (tree: Tree, s: string, from: number, to: number) =>
  to > from &&
  Array.from({ length: to }, (_, i) => i)
    .filter((i) => i + tree.longest > from)
    .some((i) =>
      Array.from({ length: Math.min(s.length, i + tree.longest) - i }, (_, j) => i + j + 1)
        .filter((e) => e > from)
        .some((e) => tree.current.has(s.slice(i, e))),
    );

/** 住所の頭の市区町村の部分の読み方。end は読んだ所 (正規化した住所の位置)、cover は一致した文字数 */
type Head = {
  codes: ReadonlySet<string> | null;
  end: number;
  cover: number;
  skipped: number;
  /** 読み替えた名前の種類と、名前の間の読み飛ばし (根拠の段) */
  steps: Step[];
};

/**
 * 名前 1 つを市区町村 codes と読んだときの根拠の段。codes の今の名前なら無し
 * (「新宮町」は今の町の名前だが、「たつの市新宮町」では旧町名)
 */
const stepOf = (tree: Tree, name: string, codes: ReadonlySet<string>): Step[] =>
  [...(tree.current.get(name) ?? [])].some((c) => codes.has(c))
    ? []
    : tree.renamed.has(name)
      ? ["renamed_ward"]
      : ["former_city"];

/**
 * 住所の残り s の頭の len 文字の町名が、そこに書かれた今の都道府県・郡・市区町村の名前の途中で終わるか
 * (「青森県…」を、大分県宇佐市の「大字青森」と読む)
 */
const cutsName = (tree: Tree, s: string, len: number) =>
  Array.from({ length: Math.max(0, Math.min(s.length, tree.longest) - len) }, (_, i) =>
    s.slice(0, len + i + 1),
  ).some((x) => tree.current.has(x));

const intersect = (a: ReadonlySet<string> | null, b: ReadonlySet<string>) =>
  a === null ? b : new Set([...b].filter((x) => a.has(x)));

/** 最も長く一致する名前で、今の市区町村の候補と重なるもの */
const longestAt = (tree: Tree, a: string, s: number, codes: ReadonlySet<string> | null) => {
  for (let e = Math.min(a.length, s + tree.longest); e > s; e--) {
    const node = tree.names.get(a.slice(s, e));
    if (!node) continue;
    const next = intersect(codes, node.codes);
    if (next.size > 0) return { e, node, next };
  }
  return null;
};

/**
 * 頭の市区町村の部分の読み方を全部。名前は続けて書かれたものをたどり、名前の前の文字と、市区町村が 1 つに
 * 決まる前の名前の間の文字 (「兵庫県戸市東灘区」の「戸市」) は読み飛ばしてよい
 */
export const heads = (tree: Tree, a: string): Head[] => {
  const out: Head[] = [{ codes: null, end: 0, cover: 0, skipped: 0, steps: [] }];
  const next = (from: number, codes: ReadonlySet<string> | null) => {
    for (let s = from; s < a.length; s++) {
      const hit = longestAt(tree, a, s, codes);
      if (hit) return { s, ...hit };
      if (codes?.size === 1) return null;
    }
    return null;
  };
  let codes: ReadonlySet<string> | null = null;
  let cover = 0;
  let skipped = 0;
  let steps: Step[] = [];
  for (let hit = next(0, null); hit; hit = next(hit.e, codes)) {
    // 前の名前との間で読み飛ばした文字数 (最初の名前なら、住所の頭から名前の前まで)
    const gap = hit.s - (out.at(-1)?.end ?? 0);
    skipped += gap;
    steps = [
      ...new Set([
        ...steps,
        ...stepOf(tree, a.slice(hit.s, hit.e), hit.next),
        ...(gap > 0 && (out.at(-1)?.cover ?? 0) > 0 ? (["name_skipped"] as const) : []),
      ]),
    ];
    cover += hit.e - hit.s;
    codes = hit.next;
    // 名前を全部町字名に残す読み方は、前を読み飛ばしてまでは採らない (町名を住所のどこからでも探すことになる)
    for (const alt of hit.node.alt)
      if (hit.e - alt > hit.s || gap === 0)
        out.push({ codes, end: hit.e - alt, cover: cover - alt, skipped, steps });
    out.push({ codes, end: hit.e, cover, skipped, steps });
  }
  return out;
};

export type ReadDeps = {
  tree: Tree;
  /** 答えに含めてよい市区町村 (地域で絞るとき)。無ければすべて */
  allow?: (lgCode: string) => boolean;
  /** 町名の索引 (頭 2 文字の鍵) */
  names: (key: string) => Promise<TownNameRow[]>;
  /** 市区町村 lgCode の中で、住所の残り rest から区域と番号を引く */
  locate: (lgCode: string, rest: string) => Promise<Located | null>;
  /** 引いた区域と番号を答えの形に。found が null なら市区町村の点 */
  result: (
    r: MatchedResult,
    found: Located | null,
    lgCode: string,
    rest: string,
  ) => Promise<MatchedResult[]>;
};

/** 正規化した住所の位置 end に当たる、元の住所の位置 */
const rawAt = (raw: string, end: number) => {
  for (let i = 0; i <= raw.length; i++) if (norm(raw.slice(0, i), true).length >= end) return i;
  return raw.length;
};

/**
 * 市区町村が 1 つに決まらないとき、続く町名を持つ市区町村に絞る (町名の索引)。町名の後ろの番号がその町にある
 * 市区町村、人口の多い市区町村の順に MAX_LIMIT まで
 */
type TownHit = { code: string; len: number; num: boolean };

const townHits = async (
  deps: ReadDeps,
  raw: string,
  rest: string,
  codes: ReadonlySet<string> | null,
): Promise<TownHit[]> => {
  const head = townNameOf(raw);
  const keys = [...new Set([...keysOf(head), ...keysOf(head.replace(/^(小字|字)/, ""))])];
  const rows = (await Promise.all(keys.map(deps.names))).flat();
  const plain = rest.replaceAll("=", "-");
  const hits = rows.flatMap((r) => {
    const name = norm(r.name);
    if (
      !plain.startsWith(name) ||
      cutsName(deps.tree, plain, name.length) ||
      (codes !== null && !codes.has(r.lg_code)) ||
      !(deps.allow?.(r.lg_code) ?? true)
    )
      return [];
    const n = /^[- ]?([0-9]+)/.exec(plain.slice(name.length))?.[1];
    return [
      {
        code: r.lg_code,
        len: name.length,
        num: n !== undefined && (r.numbers ?? []).includes(Number(n)),
      },
    ];
  });
  const pop = (c: string) => deps.tree.cities.get(c)?.population ?? 0;
  const best = [...Map.groupBy(hits, (h) => h.code)].map(([code, hs]) => ({
    code,
    len: Math.max(...hs.map((h) => h.len)),
    num: hs.some((h) => h.num),
  }));
  return best.toSorted(
    (x, y) => Number(y.num) - Number(x.num) || y.len - x.len || pop(y.code) - pop(x.code),
  );
};

/**
 * 市区町村が 1 つに決まらないとき、続く町名を持つ市区町村に絞る (町名の索引)。町名の後ろの番号がその町にある
 * 市区町村、長い町名の市区町村、人口の多い市区町村の順に MAX_LIMIT まで
 */
const byTown = async (
  deps: ReadDeps,
  raw: string,
  rest: string,
  codes: ReadonlySet<string> | null,
): Promise<string[]> =>
  (await townHits(deps, raw, rest, codes)).slice(0, MAX_LIMIT).map((h) => h.code);

const atCity = (c: CityResult): MatchedResult => {
  const sa = { ...emptySA(), pref: c.pref, county: c.county, city: c.city, ward: c.ward };
  return {
    matched_address: formatAddress(sa),
    unmatched_address: null,
    match_level: "city",
    score: 0,
    ids: { ...emptyIDs(), lg_code: c.lgCode },
    structured_address: sa,
    coordinates: c.lon != null && c.lat != null ? [c.lon, c.lat] : null,
    coordinate_level: "city",
    machiaza: emptyMachiaza(),
  };
};

type Tried = {
  code: string;
  head: Head;
  rest: string;
  found: Located | null;
  score: number[];
  steps: Step[];
};

/** 旧市区町村名・旧区名の読み替えをしない読み方を先にする */
const asWritten = (steps: readonly Step[]) =>
  steps.includes("former_city") || steps.includes("renamed_ward") ? 0 : 1;

/** 一致した文字数 (区域と番号)。住所の残りのうち、読み飛ばした文字と後ろの読まなかった部分を除いたもの */
const consumed = (rest: string, f: Located | null) => {
  const len = (x: string) => x.replace(/^-+|-+$/g, "").length;
  return f === null ? 0 : len(rest) - len(f.rest) - f.via.skipped.length - f.via.start;
};

/** 区域の前と、区域と番号の間で読み飛ばした文字に木の名前があるか */
const skipsName = (tree: Tree, rest: string, f: Located) => {
  const at = f.via.start + f.area.length;
  return named(tree, rest, 0, f.via.start) || named(tree, rest, at, at + f.via.skipped.length);
};

/** codes が 1 つの政令市の区だけなら、その市の行 */
const designatedOf = (tree: Tree, codes: ReadonlySet<string> | null): CityResult | undefined => {
  if (codes === null) return undefined;
  const ps = new Set([...codes].map((c) => tree.designated.get(c)));
  return ps.size === 1 ? [...ps][0] : undefined;
};

/** 木の市区町村 (区のある市の区) か政令市の行 */
const cityOf = (tree: Tree, code: string): CityResult | undefined =>
  tree.cities.get(code) ?? [...tree.designated.values()].find((c) => c.lgCode === code);

/** 京都の通り名の終わりの印。この直後から町名を探す */
const KYOTO_STREET_END = /通|[上下][ルる]|[東西]入[ルる]?/g;

const keyOf = (codes: ReadonlySet<string> | null) =>
  codes === null ? "" : [...codes].sort().join();

/**
 * 市区町村名から市区町村が 1 つに決まらない住所か。続く町名を持つ市区町村を最大 MAX_LIMIT まで照合するので、
 * 1 件で読む量が多い
 */
export const citiesUndecided = (tree: Tree, address: string): boolean =>
  heads(tree, norm(address, true)).at(-1)?.codes?.size !== 1;

export const read = async (deps: ReadDeps, address: string): Promise<MatchedResult[]> => {
  const a = norm(address, true);
  const tried: Tried[] = [];
  // 頭の市区町村の部分を長く読めた読み方から試し、読み飛ばし無しで区域まで読めたら、それより短い読み方は試さない
  let readTo: string | undefined;
  for (const head of heads(deps.tree, a).toReversed()) {
    if (readTo !== undefined && keyOf(head.codes) !== readTo) continue;
    const rest = a.slice(head.end);
    const many = head.codes === null || head.codes.size > 1;
    const codes = many
      ? await byTown(deps, address.slice(rawAt(address, head.end)), rest, head.codes)
      : [...(head.codes as ReadonlySet<string>)].filter((c) => deps.allow?.(c) ?? true);
    // 政令市の名前まで読み、続く町名を持つ区が無ければ、市まで読んだ読み方にする (区を書かない「横浜市」)
    const parent = many && codes.length === 0 ? designatedOf(deps.tree, head.codes) : undefined;
    if (parent && (deps.allow?.(parent.lgCode) ?? true))
      tried.push({
        code: parent.lgCode,
        head,
        rest,
        found: null,
        steps: head.steps,
        score: [head.cover, -head.skipped, 0, asWritten(head.steps), -9, parent.population ?? 0],
      });
    // 市区町村ごとの区域の照合は並べて読む (候補の市区町村ごとに索引を読むので、順に待つと遅い)
    const hits = await Promise.all(codes.map((code) => deps.locate(code, rest)));
    for (const [i, code] of codes.entries()) {
      const hit = hits[i] ?? null;
      const found = hit && !skipsName(deps.tree, rest, hit) ? hit : null;
      const c = consumed(rest, found);
      tried.push({
        code,
        head,
        rest,
        found,
        steps: [...head.steps, ...(many ? (["city_inferred"] as const) : [])],
        score: [
          head.cover + c,
          -(head.skipped + (found?.via.skipped.length ?? 0) + (found?.via.start ?? 0)),
          found === null ? 0 : found.number === null ? 1 : 2,
          asWritten(head.steps),
          -(found?.number?.rank ?? 9),
          deps.tree.cities.get(code)?.population ?? 0,
        ],
      });
      // 市区町村を 1 つに決めた読み方も、区域が引けなくても止める。短い読み方 (都道府県まで、何も読まない) が勝つには、
      // 読んだ郡・市区町村の名前を町名として読むことになり、規則 3 で採らないため。試すと全国の町名の索引を読む
      // 旧市区町村名で読んだだけなら止めない (旧村名「福村」と同じ名前の町字が他の市区町村にある)
      const current = !head.steps.includes("former_city") && !head.steps.includes("renamed_ward");
      if (head.skipped === 0 && head.cover > 0 && (found !== null || (!many && current)))
        readTo = keyOf(head.codes);
    }
  }
  // 市区町村が決まらず番号まで読めなければ、京都の通り名 (「四条通烏丸東入」) を読み飛ばして町名を探す。
  // 町名を探すのは、番号より前の、通り名の終わりの印 (通・上ル・下ル・東入・西入) の直後だけ。
  // どの位置からでも探すと、施設名の中の文字 (「株式会社」の「社」) を町名と読み、町名の索引を何十も読む
  const last = heads(deps.tree, a)
    .filter((h) => h.codes === null || h.codes.size > 1)
    .at(-1);
  const toNumber = () => tried.some((t) => t.found?.number);
  if (!tried.some((t) => t.found !== null && t.head.codes?.size === 1) && !toNumber() && last) {
    const rest = a.slice(last.end);
    // 正規化で漢数字も数字になるので、名前の中の数字 (「四条通」の 4) ではなく、区切りか末尾が続く数字を番号とみる
    const digit = rest.search(/[0-9]+(?=[-= ]|$)/);
    const before = digit < 0 ? rest : rest.slice(0, digit);
    const at = [...before.matchAll(KYOTO_STREET_END)].map((m) => m.index + m[0].length);
    const found = await Promise.all(
      [...new Set(at)].map(async (p) => {
        const raw = address.slice(rawAt(address, last.end + p));
        return (await townHits(deps, raw, rest.slice(p), last.codes)).map((h) => ({ ...h, p }));
      }),
    );
    const hits = found.flat();
    const rankOf = (h: TownHit) => Number(h.num) * 1000 + h.len;
    const top = Math.max(...hits.map(rankOf));
    for (const h of hits.filter((x) => rankOf(x) === top).slice(0, MAX_LIMIT)) {
      const r = rest.slice(h.p);
      const f = await deps.locate(h.code, r);
      if (f === null || named(deps.tree, rest, 0, h.p) || skipsName(deps.tree, r, f)) continue;
      tried.push({
        code: h.code,
        head: { ...last, skipped: last.skipped + h.p },
        steps: [...last.steps, "city_inferred", "kyoto_street_skipped"],
        rest: r,
        found: f,
        score: [
          last.cover + consumed(r, f),
          -(last.skipped + h.p + f.via.skipped.length + f.via.start),
          f.number === null ? 1 : 2,
          asWritten(last.steps),
          -(f.number?.rank ?? 9),
          deps.tree.cities.get(h.code)?.population ?? 0,
        ],
      });
    }
  }
  if (tried.length === 0) return [];
  const cmp = (x: number[], y: number[]) => {
    const i = x.findIndex((v, j) => v !== y[j]);
    return i < 0 ? 0 : y[i] - x[i];
  };
  const sorted = tried.toSorted((x, y) => cmp(x.score, y.score));
  const best = sorted[0] as Tried;
  // 一致した文字数・読み飛ばし・階層が同じで、点の優先順か人口だけが違う読み方は、市区町村を決められないので候補として全部返す
  const ties = sorted.filter((t) => cmp(t.score.slice(0, 3), best.score.slice(0, 3)) === 0);
  // 同じ市区町村の読み方が並べば、並べ替えた順 (点の優先順) で先のものを採り、市区町村は人口の多い順に並べる
  const uniq = ties
    .filter((t, i) => ties.findIndex((u) => u.code === t.code) === i)
    .toSorted((x, y) => (y.score[5] ?? 0) - (x.score[5] ?? 0));
  const out = await Promise.all(
    uniq.map(async (t) => {
      const city = cityOf(deps.tree, t.code) as CityResult;
      return deps.result({ ...atCity(city), steps: t.steps }, t.found, t.code, t.rest);
    }),
  );
  const flat = out.flat();
  // 市区町村の候補の数に、市区町村ごとの番号の候補の数 (甲乙丙丁の違いだけ) を掛ける
  return uniq.length > 1
    ? flat.map((x) => ({ ...x, candidates: uniq.length * (x.candidates ?? 1) }))
    : flat;
};
