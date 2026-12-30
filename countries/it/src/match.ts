import { createClient } from "static-db-builder/client";
import { search } from "./sdb.generated";
export type Bucket = {
  get(
    path: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
type Row = [
  string,
  string,
  string,
  string,
  number,
  string,
  string,
  number,
  number,
  string,
  string,
  string | null,
];
const pools = new WeakMap<Bucket, Map<string, unknown>>();
export function reader(bucket: Bucket) {
  const memory = pools.get(bucket) ?? new Map();
  pools.set(bucket, memory);
  const init = () =>
    createClient(search, {
      memory,
      files: async (p) => (await bucket.get(p))?.arrayBuffer() ?? null,
      range: async (p, offset, length) => {
        const block = await bucket.get(p, { range: { offset, length } });
        if (!block) throw Error("Missing SDB block");
        return block.arrayBuffer();
      },
    });
  let db: ReturnType<typeof init> | undefined;
  return async (keys: string[]): Promise<Row[]> =>
    keys.length
      ? (
          await (await (db ??= init())).entries.lookup.many([...new Set(keys)])
        ).map((r) => JSON.parse(r.v))
      : [];
}
type Read = ReturnType<typeof reader>;
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const sources: Record<string, string[]> = {
  istat: [
    "ISTAT Confini",
    "2026-01-01",
    "ISTAT, CC BY 4.0, derived interior point",
  ],
  bologna: [
    "rifter_civici_pt",
    "2026-12-30",
    "Comune di Bologna SIT, CC BY 4.0",
  ],
  ascot: [
    "Numeri Civici ASCOT",
    "2024",
    "Regione Friuli Venezia Giulia, IRDAT, IODL 2.0",
  ],
};
function result(row: Row, codes: boolean) {
  const [
    level,
    code,
    city,
    province,
    region,
    src,
    id,
    longitude,
    latitude,
    street,
    number,
    cap,
  ] = row;
  const [dataset, version, attribution] = sources[src];
  return {
    formatted_address: [street, number, cap, city, province]
      .filter(Boolean)
      .join(" "),
    latitude,
    longitude,
    match_level: level,
    coordinates_level: level,
    source: { dataset, version, attribution, id },
    ...(codes ? { codes: { municipality: code, province, region, cap } } : {}),
  };
}
function pack(rows: Row[], codes: boolean, limit: number) {
  const unique = [...new Map(rows.map((r) => [r[5] + ":" + r[6], r])).values()];
  return {
    results: unique.slice(0, limit).map((r) => result(r, codes)),
    ambiguous: unique.length > 1,
  };
}
export async function forward(
  read: Read,
  q: string,
  codes: boolean,
  limit: number,
) {
  const empty = pack([], codes, limit);
  if (/\bcasella\s+postale\b/i.test(q)) return empty;
  const clean = norm(
    q
      .replace(/\b(interno|int\.?|scala|piano)\s*\w+\b/gi, " ")
      .replace(/\b\d{5}\b/g, " "),
  ).replace(/ (italia|italy|it)$/, "");
  if (!clean) return empty;
  const words = clean.split(" ");
  const keys: string[] = [];
  for (const end of [words.length, words.length - 1]) {
    if (end !== words.length && words.at(-1)?.length !== 2) continue;
    for (let i = Math.max(0, end - 10); i < end; i++)
      keys.push("c:" + words.slice(i, end).join(" "));
  }
  const cities = await read(keys);
  const candidates = cities
    .flatMap((row) =>
      [row[2], ...row[2].split("/")].map(norm).flatMap((name) => {
        const text = clean.endsWith(" " + row[3].toLowerCase())
          ? clean.slice(0, -3)
          : clean;
        if (text !== name && !text.endsWith(" " + name)) return [];
        return [{ row, name, rest: text.slice(0, -name.length).trim() }];
      }),
    )
    .sort((a, b) => b.name.length - a.name.length);
  if (!candidates.length) return empty;
  const best = candidates.filter((a) => a.name === candidates[0].name);
  const rest = best[0].rest;
  const parts = rest.match(/^(.+?) (\d+)(?: ?([a-z]))?$/);
  const street = parts?.[1] ?? rest;
  if (street) {
    const keys = best.flatMap(({ row }) => [
      "s:" + row[1] + ":" + street,
      ...(parts
        ? ["a:" + row[1] + ":" + street + " " + parts[2] + (parts[3] ?? "")]
        : []),
    ]);
    const found = await read(keys);
    const exact = found.filter((r) => r[0] === "address");
    if (found.length) return pack(exact.length ? exact : found, codes, limit);
  }
  return pack(
    best.map((c) => c.row),
    codes,
    limit,
  );
}
