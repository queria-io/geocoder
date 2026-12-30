import type { Database } from "./sdb.generated";

const states = new Set(
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "),
);
const types: Record<string, string> = {
  R: "RUA",
  AV: "AVENIDA",
  TV: "TRAVESSA",
  TRAV: "TRAVESSA",
  ESTR: "ESTRADA",
  PCA: "PRACA",
  AL: "ALAMEDA",
  ROD: "RODOVIA",
  BC: "BECO",
};
type Query = { street: string; city: string; uf: string; number: number };
type Row = [number, number, number, number, number, number, number, number];

export function parsePoint(name: string): Query | undefined {
  const match = name.match(/^(.+?) (?:N |NUMERO )?(\d{1,9}) (.+) ([A-Z]{2})$/);
  if (!match || !states.has(match[4]) || Number(match[2]) === 0) return;
  return {
    street: match[1].replace(/^[A-Z]+/, (w) => types[w] ?? w),
    number: Number(match[2]),
    city: match[3].replace(/^(?:(?:APTO|AP|BLOCO|SALA) [A-Z0-9]+ )+/, ""),
    uf: match[4],
  };
}
export function pointKey(q: Query) {
  return q.city + "|" + q.street + "|" + Math.floor(q.number / 500);
}
function result(q: Query, row: Row, codes: boolean) {
  const [n, cep, y, x, count, spread, line, city] = row;
  return {
    formatted_address: q.street + ", " + n + ", " + q.city + " - " + q.uf,
    latitude: y / 1e6,
    longitude: x / 1e6,
    match_level: "house_number",
    coordinates_level: "address_point",
    source_record: "municipio_logradouro_numero_cep.parquet:" + line,
    observations: count,
    dispersion: spread,
    ...(codes
      ? {
          codes: {
            municipality_code: String(city),
            state: q.uf,
            postal_code: String(cep).padStart(8, "0"),
          },
        }
      : {}),
  };
}
export async function points(db: Database, q: Query, cep: string | undefined, codes: boolean) {
  const hits = await db.entries.lookup.many([pointKey(q)]);
  const rows: Row[] = hits.flatMap(({ v }) => JSON.parse(v));
  return rows
    .filter((r) => r[0] === q.number && (!cep || r[1] === Number(cep)))
    .sort((a, b) => b[4] - a[4] || a[5] - b[5] || a[6] - b[6])
    .map((row) => result(q, row, codes));
}
