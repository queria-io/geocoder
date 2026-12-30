import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
export type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
const caches = new WeakMap<Bucket, Map<string, unknown>>();
export function reader(bucket: Bucket) {
  const memory = caches.get(bucket) ?? new Map();
  caches.set(bucket, memory);
  const start = () =>
    createClient(search, {
      memory,
      files: async (p) => (await bucket.get(p))?.arrayBuffer() ?? null,
      range: async (p, offset, length) => {
        const block = await bucket.get(p, { range: { offset, length } });
        if (!block) throw Error("Missing SDB block");
        return block.arrayBuffer();
      },
    });
  let client: ReturnType<typeof start> | undefined;
  return async (keys: string[]) =>
    keys.length
      ? (
          await (
            await (client ??= start())
          ).entries.lookup.many([...new Set(keys)])
        ).map(({ k, v }) => ({ k, value: JSON.parse(v) }))
      : [];
}
export type Read = ReturnType<typeof reader>;
export function norm(s: string) {
  return s
    .toLowerCase()
    .normalize("NFC")
    .replaceAll("ñ", "nxxn")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
const types: Record<string, string> = {
  c: "calle",
  cl: "calle",
  av: "avenida",
  avda: "avenida",
  pza: "plaza",
  pl: "plaza",
  ctra: "carretera",
};
export function parse(input: string) {
  const q = input
    .trim()
    .replace(/,?\s*españa$/iu, "")
    .replace(/,\s*\d+[ºª°]\s*\w*\s*,/u, ",");
  if (/\bapartado (?:de )?correos\b/i.test(q)) return;
  const zip = q.match(/\b\d{5}\b/);
  // A municipality can contain commas. Prefer the separator following the portal.
  const separator = [...q.matchAll(/\d(?:[a-z]|bis|acc[a-z]?)?\s*,/gi)].at(-1);
  const split = zip
    ? zip.index!
    : separator
      ? separator.index! + separator[0].length - 1
      : q.lastIndexOf(",");
  const head = (split < 0 ? q : q.slice(0, split)).trim().replace(/,\s*$/, "");
  const city = split < 0 ? "" : norm(q.slice(split + (zip ? 5 : 1)));
  if (!zip && !city) return;
  const number = head.match(
    /[\s,]+(?:(km|pk|n[º°.]?)\s*)?(\d+)(?:\s*([a-z]|bis|acc[a-z]?|[a-z]\d+))?$/i,
  );
  const label = norm(number ? head.slice(0, number.index) : head);
  // Some authorities put two road classes in tipo_vial, separated by a comma or slash.
  const compound = head.match(/^\p{L}{2,}\s*[,/]\s*\p{L}+(?=\s)/u);
  const [first, ...rest] = label.split(" ");
  const kind = compound ? norm(compound[0]) : first;
  const bare = rest.join(" ");
  const names = [
    label,
    compound ? label.slice(kind.length).trim() : "",
    bare,
    bare.replace(/^(de la |del |de |la |el )/, ""),
  ].filter(Boolean);
  return {
    zip: zip?.[0],
    city,
    kind: types[kind] ?? kind,
    names: [...new Set(names)],
    num: number ? (number[2] + (number[3] ?? "")).toUpperCase() : "",
    pk: /^(km|pk)$/i.test(number?.[1] ?? ""),
  };
}
type Query = NonNullable<ReturnType<typeof parse>>;
type Point = [string, string | null, number, number, string];
type Street = [string, string, string | null, string, string, Point[]];
const source = {
  dataset: "queria/es_ign",
  version: "2026-11-11",
  attribution: "Obra derivada de CartoCiudad 2026 CC-BY 4.0 scne.es",
};
export function result(s: Street, p: Point, level: string, codes: boolean) {
  const [city, ine, kind, street, type] = s;
  const [number, zip, y, x, id] = p;
  return {
    matched_address: [
      [kind, street, level === "street" ? null : number]
        .filter(Boolean)
        .join(" "),
      city,
    ].join(", "),
    latitude: y / 1e6,
    longitude: x / 1e6,
    match_level: level,
    coordinates_level:
      level === "street"
        ? "street_sample"
        : type === "Portal"
          ? "portal"
          : "kilometre",
    source: { ...source, id_porpk: id },
    ...(codes ? { codes: { ine_mun: ine, cod_postal: zip } } : {}),
  };
}
async function cities(read: Read, q: Query) {
  if (q.city) return [q.city];
  return (await read(["z:" + q.zip]))
    .flatMap((x) => x.value as string[])
    .slice(0, 32);
}
export async function forward(
  read: Read,
  input: string,
  codes: boolean,
  limit: number,
  suggest = false,
) {
  const q = parse(input);
  if (!q) return { results: [], ambiguous: false };
  let places = await cities(read, q);
  let names = q.names;
  if (suggest) {
    const prefixes = names.filter((n) => n.length >= 3);
    names = (
      await read(
        places.flatMap((c) =>
          prefixes.map((n) => "a:" + c + ":" + n.slice(0, 3)),
        ),
      )
    )
      .flatMap((x) => x.value as string[])
      .filter((n) => prefixes.some((p) => n.startsWith(p)))
      .slice(0, 20);
  }
  const lookup = (cs: string[]) =>
    read(cs.flatMap((c) => names.map((n) => "s:" + c + ":" + n)).slice(0, 96));
  let hits = await lookup(places);
  if (!hits.length && q.city) {
    const alternatives = (await read(["m:" + q.city])).flatMap(
      (x) => x.value as string[],
    );
    hits = await lookup(alternatives);
  }
  const ranked: { score: number; item: ReturnType<typeof result> }[] = [];
  for (const { value } of hits) {
    const s = value as Street;
    if ((s[4] !== "Portal") !== q.pk) continue;
    const points = s[5].filter((p) => !q.zip || p[1] === q.zip);
    if (!points.length) continue;
    const exact = q.num
      ? points.filter((p) => p[0].toUpperCase().replace(/\s+/g, "") === q.num)
      : [];
    const score =
      (exact.length ? 4 : 0) +
      (norm(s[2] ?? "") === q.kind ? 2 : 0) +
      (norm(s[3]) === q.names[0] ? 1 : 0);
    for (const p of exact.length
      ? exact
      : [points[Math.floor(points.length / 2)]]) {
      ranked.push({
        score,
        item: result(
          s,
          p,
          exact.length ? (q.pk ? "kilometre" : "number") : "street",
          codes,
        ),
      });
    }
  }
  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      a.item.source.id_porpk.localeCompare(b.item.source.id_porpk),
  );
  return {
    results: ranked.slice(0, limit).map((x) => x.item),
    ambiguous: ranked.length > 1 && ranked[0].score === ranked[1].score,
  };
}
