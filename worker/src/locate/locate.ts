// 住所の残り (市区町村名より後) から点を引く。規則は次の 4 つだけ:
//   1. 区域の名前 (match_area) は出典の名前のまま、住所と同じ正規化 (norm) で引く
//   2. 住所の頭から最も長く一致した節点 (区域、点のある区域＋番号) を採る。点の無い地番は親の番号の点を、点の無い区域は
//      名前の頭が一致する最も長い区域の点を使う。長さは自前の点のある区域と番号で数える。同じ長さなら読み飛ばした文字の少ないもの、次に点の優先順
//      (point_priority の rank) の小さいもの
//   3. 区域の名前のあとに索引に無い文字があれば、読み飛ばして番号を引く。番号は区域そのものと、
//      地番を振る区域 (起番でない小字なら大字・丁目) で引く。書かれたとおりの番号に点が無ければ、
//      頭の甲乙丙丁を外した番号でも引く (出典によって甲乙丙丁を番号に書くものと書かないものがある)。
//      外した字は照合できなかった部分に残す。住所の番号に甲乙丙丁が無く、甲乙丙丁を付けた番号にだけ
//      点があれば、当たったものをすべて候補として返す。「丁目」と書かれた数字は地番として読まない
//      (区域に無い丁目は、読み飛ばす文字として扱う)。読み飛ばす文字が建物名なら番号を読まない。
//      地番の枝番は「イ」「ロ」で始まるもの (「5117-ロ1」) も読む
//   4. 住所の頭から番号まで読めたら、途中から読む読み方は使わない。途中から読むときも、頭から読んだ区域の
//      名前の途中から始まる区域 (「東本町5」の「本町」) は読まない (名前の後半が重なる別の区域の番号を採らない)
import { CHOME, norm } from "./norm";

export type Point = readonly [number, number];

/** 番号 1 つ分の点。rank は point_priority の rank (小さいほど優先) */
export type NumberPoint = {
  rank: number;
  point: Point;
  machiazaId: string | null;
  /** ABR の町字の表の行から引いたときの ID (住居表示の街区・住居、地番) */
  ids?: { blk_id?: string; rsdt_id?: string | null; rsdt2_id?: string | null; prc_id?: string };
  /** point_priority の point_type (rsdt・block は住居表示の番号、ほかは地番) */
  pointType: string;
  source: string;
  parts: readonly string[];
  /** 街区符号の無い住居番号か (道路の名前に号だけを振った町字)。parts は住居番号から始まる */
  noBlock?: true;
  /** 番号に自前の点が無く、親の番号 (「45-11」の「45」) の点を使ったときの、その親の番号の点 */
  parent?: NumberPoint;
};

/** 区域 1 つ分の番号。has は点の無い番号も含めて、番号を 1 つでも持つか */
export type Numbers = {
  has: boolean;
  points: ReadonlyMap<string, NumberPoint>;
  /** 照合の索引から補完する住居番号。区域と番号の完全一致に限る */
  exactResidences?: ReadonlyMap<string, NumberPoint>;
};

export type Area = {
  /** 索引に載っている区域の名前 (出典の表記のまま) */
  name: string;
  point: Point | null;
  /** 区域そのものの点か (false は下の町字の点の平均など) */
  own: boolean;
  machiazaId: string | null;
  /** 地番を振る区域の名前 (正規化したもの) */
  numbering: string | null;
};

export type Located = {
  /** 区域と番号のどちらにも点が無ければ null (市区町村の点を返す) */
  point: Point | null;
  /** 一致した区域の名前 (正規化したもの) */
  area: string;
  machiazaId: string | null;
  number: NumberPoint | null;
  /** 住所の残りのうち、使わなかった後ろの部分 */
  rest: string;
  /** 住所の書き方からは決められない、ほかの候補 (甲乙丙丁の違いだけの番号) */
  others?: Located[];
  /** 照合の根拠。住所の何文字目から区域を読んだか、区域と番号の間で読み飛ばした文字、番号の甲乙丙丁の扱い */
  via: Via;
};

export type Via = {
  /** 区域を読み始めた位置 (住所の残りの何文字目か。0 なら頭から) */
  start: number;
  /** 区域と番号の間で読み飛ばした文字。無ければ "" */
  skipped: string;
  /** 番号の頭の甲乙丙丁を外して引いたか */
  dropped: boolean;
  /** 番号に甲乙丙丁を付けて引いたか */
  added: boolean;
  /** 区域の点が区域そのものの点か (false は下の町字の点の平均など)。番号の点なら null */
  own: boolean | null;
};

// 枝番は数字のほか、「イ」「ロ」で始まるもの (「5117-ロ1」「4366-イ」) も読む。後ろに数字か片仮名が続くものは別の枝番か建物名なので読まない (「ロ12マンション」を「ロ1」と読まない)
const NUM =
  /^[- ]?([甲乙丙丁]?[0-9]+[甲乙丙丁]?)(?:-([甲乙丙丁]?[0-9]+|[イロ][0-9]*(?![0-9ァ-ヺ])))?(?:-([0-9]+))?/;

/**
 * 建物名とみる文字。英字か、2 字以上続く片仮名で後ろに漢字が続かないもの (「グランドハイツ」「コーポ」)。
 * 片仮名の後ろに漢字が続く名前 (「ソデ山」) は小字なので建物名とみない。長音は正規化で「-」になっている
 */
const BUILDING = /[A-Za-z]|[ァ-ヺ](?:-?[ァ-ヺ])+(?![-]?[ァ-ヺ一-鿿々])/;

type Option = {
  score: readonly [number, number, number, number, number];
  located: Located;
  supplemental?: true;
};

/** 住居表示の番号の点の種類 (ほかは地番) */
export const RESIDENTIAL: ReadonlySet<string> = new Set(["rsdt", "block"]);

const better = (a: Option["score"], b: Option["score"]): boolean => {
  const i = a.findIndex((x, j) => x !== b[j]);
  return i >= 0 && a[i] > b[i];
};

/** 区域の名前の頭の部分で、区域になっているもの (長い順) */
const parentAreas = (k: string, areas: ReadonlyMap<string, Area>): string[] =>
  Array.from({ length: Math.max(0, k.length - 1) }, (_, i) => k.slice(0, k.length - 1 - i)).filter(
    (p) => areas.has(p),
  );

const options = (
  rest: string,
  marked: string,
  s: number,
  e: number,
  areas: ReadonlyMap<string, Area>,
  numbers: (k: string) => Numbers,
): Option[] => {
  const k = rest.slice(s, e);
  const area = areas.get(k) as Area;
  const t = rest.slice(e);
  const numbering = area.numbering;
  // 「丁目」と書かれた数字は地番として読まない (区域に無い丁目なら、読み飛ばして後ろの番号を引く)
  const nums = [...marked.slice(e).matchAll(/[甲乙丙丁]?[0-9]+(=?)/g)];
  const direct = nums[0]?.[1] === "" ? NUM.exec(t) : null;
  const at = direct ? -1 : (nums.find((x) => x[1] === "")?.index ?? -1);
  // 読み飛ばす文字が建物名 (片仮名の続く名前や英字。「グランドハイツ」) なら、後ろの番号は部屋番号なので読まない
  // 名前の無い区域 (町字の無い市区町村そのもの) は、市区町村名のすぐ後ろの番号だけを引く。文字を読み飛ばすと、
  // 頭から番号まで読めたことになり、途中から読む区域 (「上東山123」の「東山」) を試さなくなる
  const skip =
    k !== "" &&
    !direct &&
    at >= 0 &&
    !BUILDING.test(t.slice(0, at)) &&
    (numbers(k).has || (numbering !== null && numbers(numbering).has));
  const m = direct ?? (skip ? NUM.exec(t.slice(at)) : null);
  const skipped = skip ? at : 0;
  const hits: { cover: number; guessed: number; rank: number; located: Located }[] = [];
  let supplement: Option | null = null;
  if (m) {
    // 2 つ目より後ろに丁目と書かれた数字があれば、その手前までを番号にする (「10-3丁目5」は 10)
    const read = marked.slice(e + skipped, e + skipped + m[0].length + 1);
    const chomeAt = read.indexOf(CHOME);
    const head = chomeAt < 0 ? null : read.slice(0, chomeAt).replace(/^[- ]/, "");
    const parts = m
      .slice(1)
      .filter((x): x is string => x !== undefined)
      .slice(0, head === null ? undefined : head.split("-").length - 1);
    const keys = [...Array(parts.length).keys()].map((j) =>
      parts.slice(0, parts.length - j).join("-"),
    );
    // 照合の索引の住居番号は、読み飛ばしや番号の省略が無く、住所の残り全体に当たるときだけ使う。
    const exact =
      s === 0 && direct !== null && chomeAt < 0 && t === `${m[0]}-`
        ? numbers(k).exactResidences?.get(parts.join("-"))
        : undefined;
    if (exact !== undefined && exact.machiazaId !== null) {
      supplement = {
        score: [k.length + m[0].length, 0, 0, -exact.rank, 0],
        supplemental: true,
        located: {
          point: exact.point,
          area: k,
          machiazaId: exact.machiazaId,
          number: exact,
          rest: "",
          via: { start: 0, skipped: "", dropped: false, added: false, own: null },
        },
      };
    }
    // 番号を引く順: 書かれたとおりの番号、頭の甲乙丙丁を外した番号、(番号に甲乙丙丁が無ければ) 甲乙丙丁を付けた番号。
    // それぞれ長い順に引き、区域そのものか地番を振る区域で当たった段で止める。甲乙丙丁を付けた番号は、
    // 当たったものをすべて候補にする (住所からはどれか決められない)
    const stages: { ns: (key: string) => string[]; drop: boolean; add: boolean }[] = [
      { ns: (key) => [key], drop: false, add: false },
      { ns: (key) => (/^[甲乙丙丁]/.test(key) ? [key.slice(1)] : []), drop: true, add: false },
      {
        ns: (key) => (/^[0-9]/.test(key) ? [..."甲乙丙丁"].map((c) => c + key) : []),
        drop: false,
        add: true,
      },
    ];
    for (const stage of stages) {
      for (const kk of numbering === null ? [k] : [k, numbering]) {
        const node = numbers(kk).points;
        const found = keys
          .map((key) => ({ key, ns: stage.ns(key).filter((n) => node.has(n)) }))
          .find((x) => x.ns.length > 0);
        if (found === undefined) continue;
        // 照合できた文字数は住所に書かれた番号の長さで数える。外した字は照合できなかった部分に残す
        const dropped = stage.drop ? found.key[0] : "";
        const all = found.ns
          .map((n) => node.get(n) as NumberPoint)
          .sort((a, b) => a.rank - b.rank)
          .map((hit): Located => ({
            point: hit.point,
            area: kk,
            machiazaId: hit.machiazaId ?? areas.get(kk)?.machiazaId ?? null,
            number: hit,
            rest: dropped + t.slice(skipped + (/^[- ]/.test(m[0]) ? 1 : 0) + found.key.length),
            via: {
              start: s,
              skipped: t.slice(0, skipped),
              dropped: stage.drop,
              added: stage.add,
              own: null,
            },
          }));
        const first = all[0] as Located;
        hits.push({
          cover: k.length + found.key.length - dropped.length,
          guessed: stage.add ? 1 : 0,
          rank: (first.number as NumberPoint).rank,
          located: all.length > 1 ? { ...first, others: all.slice(1) } : first,
        });
      }
      if (hits.length > 0) break;
    }
  }
  // 名前の無い区域の点 (小字の点の平均) は、番号が無ければ返さない (市区町村の点を返す)
  if ((s === 0 && k !== "") || hits.length > 0) {
    const chain = [k, ...parentAreas(k, areas)];
    // 区域の点。点が無ければ、名前の頭が一致する最も長い区域の点を使う。それも無ければ null (市区町村の点を返す)
    const from = chain.find((kk) => areas.get(kk)?.point);
    // 町字に結び付かない区域 (位置参照情報にだけある小字) は、点を取った区域までの照合にする
    const at = area.machiazaId === null ? from : k;
    if (at !== undefined) {
      const source = from === undefined ? undefined : areas.get(from);
      hits.push({
        // 番号まで読めた点を先に採るため、一致した長さは自前の点のある区域の名前で数える
        cover: (chain.find((kk) => areas.get(kk)?.point && areas.get(kk)?.own) ?? from ?? "")
          .length,
        guessed: 0,
        rank: 9,
        located: {
          point: source?.point ?? null,
          area: at,
          machiazaId: areas.get(at)?.machiazaId ?? null,
          number: null,
          rest: k.slice(at.length) + t,
          via: {
            start: s,
            skipped: "",
            dropped: false,
            added: false,
            own: at === from && source?.own === true,
          },
        },
      });
    }
  }
  const result = hits.map<Option>((h) => ({
    score: [h.cover, -h.guessed, -skipped, -h.rank, -s],
    located: h.located,
  }));
  if (supplement !== null) result.push(supplement);
  return result;
};

/**
 * 照合に使う住所の残りの 2 つの形。marked は丁目の印を残したもの (番号を読むときに使う)、
 * plain は印を「-」に戻したもの (区域の名前を引くときに使う)。2 つは同じ長さで、位置がそろう
 */
const prepared = (rest: string): { marked: string; plain: string } => {
  // 末尾の丁目の印は残す (外すと「本町3丁目」の 3 を地番として読む)
  const marked = rest.endsWith(CHOME) ? rest : rest.replace(/-+$/, "") + "-";
  return { marked, plain: marked.replaceAll(CHOME, "-") };
};

/** 丁目の印が付いていない数字があるか (番号として読める数字があるか) */
const UNMARKED_NUMBER = /[0-9]+(?!=|[0-9])/;

/**
 * 住所の残り rest (市区町村名より後) から点を引く。numbers は区域の名前 (正規化したもの) の番号で、
 * 照合の前に読んでおく (candidates が引く区域の名前を返す)
 */
export const locate = (
  rest: string,
  areas: ReadonlyMap<string, Area>,
  numbers: (k: string) => Numbers,
): Located | null => {
  const { marked, plain: r } = prepared(rest);
  let best: Option | null = null;
  let supplement: Option | null = null;
  // 住所の頭から読める区域の名前の長さ (最長)。途中から読むのは、この名前より後ろから始まる区域だけ
  let head = 0;
  for (let e = r.length; e > 0 && head === 0; e--) if (areas.has(r.slice(0, e))) head = e;
  for (let s = 0; s < r.length; s++) {
    // 住所の頭から番号まで読めたら、途中から読む読み方は使わない
    if (s === 1 && best?.located.number) break;
    // 頭から読んだ区域の名前の途中から始まる区域 (「東本町」の「本町」) は読まない
    if (s > 0 && s < head) continue;
    // 名前の無い区域 (町字の無い市区町村の、市区町村そのものの区域) は住所の頭でだけ読む
    for (let e = r.length; e > s || (s === 0 && e === 0); e--) {
      if (!areas.has(r.slice(s, e))) continue;
      for (const o of options(r, marked, s, e, areas, numbers)) {
        if (o.supplemental) {
          if (supplement === null || better(o.score, supplement.score)) supplement = o;
        } else if (best === null || better(o.score, best.score)) {
          best = o;
        }
      }
    }
  }
  // 同じ入力を既存の住居表示で最後まで照合できたときは、その点を維持する。地番で最後まで照合できたときも維持するが、
  // 補完の住居番号があれば住居表示の区域なので、同じ番号の地番より住居番号を先にする (numbersOf と同じ順)
  const full = best?.located.number && /^-*$/.test(best.located.rest) ? best.located : null;
  if (full && (supplement === null || RESIDENTIAL.has((full.number as NumberPoint).pointType)))
    return full;
  return supplement?.located ?? best?.located ?? null;
};

/** 照合で番号を引くかもしれない区域の名前。照合の前に、この区域の番号を読んでおく */
export const candidates = (rest: string, areas: ReadonlyMap<string, Area>): string[] => {
  const { marked, plain: r } = prepared(rest);
  const keys = new Set<string>();
  for (let s = 0; s < r.length; s++)
    for (let e = r.length; e > s || (s === 0 && e === 0); e--) {
      const k = r.slice(s, e);
      const a = areas.get(k);
      // 後ろに丁目の印の無い数字が無ければ番号を引かない (options は丁目と書かれた数字を番号として読まない)
      if (!a || !UNMARKED_NUMBER.test(marked.slice(e))) continue;
      keys.add(k);
      if (a.numbering !== null) keys.add(a.numbering);
    }
  return [...keys];
};

/** 住所の残り。住所を正規化し、市区町村名 (政令市は市名＋区名、区名、市名) より後ろを返す */
export const remainder = (
  address: string,
  city: { pref: string; county: string | null; city: string; ward: string | null },
): string => {
  const a = norm(address, true);
  const names = [norm(city.city + (city.ward ?? "")), norm(city.ward), norm(city.city)];
  const hit = names.find((n) => n !== "" && a.includes(n));
  if (hit !== undefined) return a.slice(a.indexOf(hit) + hit.length);
  return [city.pref, city.county].reduce<string>((s, n) => {
    const nn = norm(n);
    return nn !== "" && s.includes(nn) ? s.slice(s.indexOf(nn) + nn.length) : s;
  }, a);
};

export const EMPTY_NUMBERS: Numbers = { has: false, points: new Map() };
