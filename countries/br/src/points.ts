import replacementsForKey from "./spelling.json";
import { distanceM } from "../../../worker/src/nearby";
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
  if (/^(?:CAIXA POSTAL|CP )|\b(?:S N|SEM NUMERO)\b/.test(name)) return;
  const match = name.match(
    /^(.+?) (?:N |NUMERO )?(\d{1,9}) ((?:(?:APTO|AP|BLOCO|SALA) [A-Z0-9]+ )*[A-Z ]+) ([A-Z]{2})$/,
  );
  if (!match || /\bKM$/.test(match[1]) || !states.has(match[4]) || Number(match[2]) === 0) return;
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
export async function pointRows(db: Database, q: Query, cep: string | undefined, codes: boolean) {
  const keys = [pointKey(q)];
  // Include the next band at a boundary so close neighbours stay eligible.
  const edge = q.number % 500;
  if ((edge < 50 && q.number >= 500) || edge >= 450)
    keys.push(pointKey({ ...q, number: q.number + (edge < 50 ? -500 : 500) }));
  const hits = await db.entries.lookup.many(keys);
  const rows: Row[] = hits
    .flatMap(({ v }) => JSON.parse(v))
    .filter((r: Row) => !cep || r[1] === Number(cep));
  if (!rows.length && !hits.length) {
    const alternatives = aliases(q.street);
    if (alternatives.length) {
      const prefix = q.city.length + 1;
      const names = await db.entries.lookup.many(
        alternatives.map((street) => pointKey({ ...q, street })),
      );
      const matches = names.flatMap<ReturnType<typeof rank>[number]>(({ k, v }) => {
        const selected: Row[] = JSON.parse(v).filter((r: Row) => !cep || r[1] === Number(cep));
        return rank({ ...q, street: k.slice(prefix, k.lastIndexOf("|")) }, selected, codes).map(
          (item) => ({ ...item, street_variant: true }),
        );
      });
      return {
        rows,
        direct: matches.sort(
          (a, b) =>
            Number(b.coordinates_level === "address_point") -
            Number(a.coordinates_level === "address_point"),
        ),
      };
    }
  }
  return { rows, direct: rank(q, rows, codes) };
}

type Ranked = Array<ReturnType<typeof rank>[number]>;
export async function rankDistrict(
  q: Query,
  locality: string,
  direct: Ranked,
  rows: Row[],
  groups: () => Promise<Database>,
) {
  if (!direct.length || !rows.length) return;
  // Keep estimates from other CEPs only when an exact number would
  // otherwise suppress them. Reuse the rows already read for this band.
  const first = direct[0];
  const remaining =
    first.coordinates_level === "address_point"
      ? rows.filter((r) => r[0] !== q.number && r[1] !== Number(first.codes?.postal_code))
      : [];
  const estimates =
    remaining.length >= 2
      ? estimate(q, remaining, true).filter(
          (p) =>
            p.coordinates_level === "interpolation" &&
            distanceM(p.latitude, p.longitude, first.latitude, first.longitude) > 1000,
        )
      : [];
  if (direct.length === 1 && !estimates.length) return;
  const key = [q.uf, q.city, q.street].join("|");
  const entries = await (await groups()).entries.lookup.many([key]);
  const streets: ClusterRow[] = entries.flatMap(({ v }) => JSON.parse(v));
  const local = streets.filter((r) => r[0] === locality);
  const proof = new Map(local.map((r) => [r[1], r[6]]));
  const line = (p: Ranked[number]) => proof.get(p.codes?.postal_code ?? "");
  direct.sort((a, b) => Number(!!line(b)) - Number(!!line(a)));
  // Never displace a supported number. For a distant alternative, the
  // district and CEP must identify each other on this street.
  if (
    !line(direct[0]) &&
    local.length === 1 &&
    streets.filter((r) => r[1] === local[0][1]).length === 1
  ) {
    const alternate = estimates.find(line);
    if (alternate) direct.unshift(alternate);
  }
  for (const p of direct)
    if (line(p))
      Object.assign(p, {
        locality_evidence: "municipio_logradouro_cep_localidade.parquet:" + line(p),
      });
}
const replacements: Record<string, string> = {
  JUNIOR: "JR",
  JR: "JUNIOR",
  DOUTOR: "DR",
  DR: "DOUTOR",
  PROF: "PROFESSOR",
  PROFESSOR: "PROF",
  GENERAL: "GAL",
  GAL: "GENERAL",
  CORONEL: "CEL",
  CEL: "CORONEL",
  SAO: "S",
  SOUZA: "SOUSA",
  SOUSA: "SOUZA",
  LUIZ: "LUIS",
  LUIS: "LUIZ",
  VIANNA: "VIANA",
  VIANA: "VIANNA",
  MANOEL: "MANUEL",
  MANUEL: "MANOEL",
};
function aliases(street: string) {
  const [type, ...parts] = street.split(" ");
  if (!parts.length || parts.join("").length < 4 || parts.includes("SEM")) return [];
  const variants = new Set<string>();
  const clean = street.replace(/ (?:DE|DA|DO|DAS|DOS) /g, " ");
  variants.add(clean);
  if (clean === street && parts.length === 1)
    for (const link of ["DE", "DA", "DO", "DAS", "DOS"])
      variants.add([type, link, ...parts].join(" "));
  variants.add(street.replace(/[A-Z]+/g, (w) => replacements[w] ?? w));
  variants.delete(street);
  return [...variants];
}
function rank(q: Query, rows: Row[], codes: boolean) {
  const support = new Map<number, number>();
  for (const row of rows) support.set(row[1], (support.get(row[1]) ?? 0) + 1);
  const exact = rows
    .filter((r) => r[0] === q.number)
    .sort(
      (a, b) =>
        // A singleton has zero measured dispersion by construction. Within
        // the 25 m evaluation band, prefer evidence from nearby numbers.
        Math.max(a[5], 25) - Math.max(b[5], 25) ||
        support.get(b[1])! - support.get(a[1])! ||
        a[5] - b[5] ||
        b[4] - a[4] ||
        a[6] - b[6],
    )
    .map((row) => result(q, row, codes));
  if (exact.length) return exact;
  return estimate(q, rows, codes);
}

function estimate(q: Query, rows: Row[], codes: boolean) {
  const n = q.number;
  const candidates = [];
  for (const group of Object.values(Object.groupBy(rows, (r) => r[1]))) {
    if (!group) continue;
    const near = group.sort((a, b) => Math.abs(a[0] - n) - Math.abs(b[0] - n));
    for (const same of [true, false]) {
      const eligible = same ? near.filter((r) => r[0] % 2 === n % 2) : near;
      const a = eligible.find((r) => r[0] < n),
        b = eligible.find((r) => r[0] > n);
      if (!a || !b) continue;
      const span = distanceM(a[2] / 1e6, a[3] / 1e6, b[2] / 1e6, b[3] / 1e6);
      // Limit interpolation to a short segment in the same postal area.
      if (span > 200) continue;
      const fraction = (n - a[0]) / (b[0] - a[0]);
      const pos = (i: 2 | 3) => (a[i] + fraction * (b[i] - a[i])) / 1e6;
      const base = result(q, a, codes);
      candidates.push({
        formatted_address: q.street + ", " + n + ", " + q.city + " - " + q.uf,
        latitude: pos(2),
        longitude: pos(3),
        match_level: "house_number",
        coordinates_level: "interpolation",
        source_record: base.source_record,
        second_source_record: result(q, b, codes).source_record,
        range: [a[0], b[0]],
        ...(codes ? { codes: base.codes } : {}),
      });
      break;
    }
  }
  // A short, one-sided cluster can estimate the street near a missing
  // number. Do not present this as a verified number or extrapolate.
  if (!candidates.length && rows.length >= 2 && rows.every((row) => row[1] === rows[0][1])) {
    const [a, b] = rows.sort((a, b) => Math.abs(a[0] - n) - Math.abs(b[0] - n));
    if (
      a[1] === b[1] &&
      Math.abs(n - a[0]) <= 25 &&
      distanceM(a[2] / 1e6, a[3] / 1e6, b[2] / 1e6, b[3] / 1e6) <= 100
    ) {
      const base = result(q, a, codes);
      candidates.push({
        formatted_address: q.street + ", " + q.city + " - " + q.uf,
        latitude: base.latitude,
        longitude: base.longitude,
        match_level: "street",
        coordinates_level: "nearby_number",
        source_record: base.source_record,
        second_source_record: result(q, b, codes).source_record,
        range: [a[0], b[0]],
        ...(codes ? { codes: base.codes } : {}),
      });
    }
  }
  return candidates.sort((a, b) => a.range[1] - a.range[0] - (b.range[1] - b.range[0]));
}

// Query only after first-pass abstention. A consonant key proposes spellings,
// but cannot by itself justify returning a location.
function stem(street: string) {
  return street
    .replace(/^[A-Z]+ /, "")
    .replace(/(^| )(DA|DE|DO|DAS|DOS|E) /g, " ")
    .trim();
}
function spelling(name: string) {
  for (const [a, b] of Object.entries(replacementsForKey)) name = name.replaceAll(a, b);
  return name;
}
function oneEdit(a: string, b: string): boolean {
  if (a.length > b.length) return oneEdit(b, a);
  if (b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length === b.length)) === b.slice(i + 1);
}

// Keep the order and require two surviving words for a missing word.
function missingWord(a: string, b: string): boolean {
  const shorter = a.split(" "),
    longer = b.split(" ");
  if (shorter.length < 2 || longer.length !== shorter.length + 1) return false;
  let i = 0;
  while (i < shorter.length && shorter[i] === longer[i]) i++;
  return shorter.slice(i).join(" ") === longer.slice(i + 1).join(" ");
}

export async function recover(
  db: Database,
  directory: () => Promise<Database>,
  q: Query,
  cep: string | undefined,
  codes: boolean,
  evidence?: { locality: string; groups: () => Promise<Database> },
) {
  const name = stem(q.street);
  if (name.length < 4 || /\b(?:SEM NOME|SEM DENOMINACAO)\b/.test(q.street)) return [];
  const prefix = q.uf + "|" + q.city + "|";
  const key = prefix + spelling(name).replace(/[ AEIOUH]/g, "");
  const keys = [key];
  if (name.length >= 7 && !/\d/.test(name)) {
    keys.push(prefix + "<" + name.slice(0, 4), prefix + ">" + name.slice(-4));
  }
  const hits = await (await directory()).entries.lookup.many(keys);
  const streets: string[] = hits.filter((r) => r.k === key).flatMap(({ v }) => JSON.parse(v));
  if (streets.includes(q.street)) return [];
  const type = q.street.split(" ")[0];
  let alternatives = streets.filter((street) => {
    const other = stem(street);
    if (street.split(" ")[0] !== type) return name === other && name.includes(" ");
    if (name === other) return true;
    if (/\d/.test(name + other)) return false;
    return name.length >= 7 && oneEdit(spelling(name), spelling(other));
  });
  const edgeOnly = !alternatives.length;
  if (edgeOnly && keys.length > 1) {
    const edges = new Set<string>(
      hits.filter((r) => r.k !== key).flatMap(({ v }) => JSON.parse(v)),
    );
    if (edges.has(q.street)) return [];
    alternatives = [...edges].filter((street) => {
      if (!street.startsWith(type + " ")) return false;
      const other = stem(street);
      return (
        oneEdit(spelling(name), spelling(other)) ||
        missingWord(name, other) ||
        missingWord(other, name)
      );
    });
  }
  // Only broaden an empty directory result. Keep one full anchor word
  // and require matching initials if only two words are available.
  const corroborate = !alternatives.length;
  if (corroborate && evidence && keys.length > 1) {
    const words = spelling(name).split(" ");
    const candidates = new Set<string>(hits.flatMap(({ v }) => JSON.parse(v)));
    alternatives = [...candidates].filter((street) => {
      const other = stem(street);
      if (name === other) return false;
      if (!street.startsWith(type + " ") || /\d/.test(other)) return false;
      const parts = spelling(other).split(" ");
      return (
        parts.length === words.length &&
        words.length > 1 &&
        words.filter((word, i) => parts[i] !== word).length === 1 &&
        (words.length >= 3 || words.every((w, i) => w[0] === parts[i][0])) &&
        words.some((word, i) => word.length >= 4 && parts[i] === word)
      );
    });
  }
  if (!alternatives.length || alternatives.length > 4) return [];
  const [values, groups] = await Promise.all([
    db.entries.lookup.many(alternatives.map((street) => pointKey({ ...q, street }))),
    corroborate && evidence
      ? evidence
          .groups()
          .then((index) => index.entries.lookup.many(alternatives.map((street) => prefix + street)))
      : undefined,
  ]);
  const matches = values.flatMap(({ k, v }) => {
    const street = k.split("|")[1];
    const selected: Row[] = JSON.parse(v).filter(
      (r: Row) => r[0] === q.number && (!cep || r[1] === Number(cep)),
    );
    const group = groups?.find((entry) => entry.k === prefix + street);
    const rows: ClusterRow[] = group ? JSON.parse(group.v) : [];
    return selected.flatMap((row) => {
      // A CEP shared with another district cannot corroborate this variant.
      const samePostal = rows.filter((r) => Number(r[1]) === row[1]);
      if (
        corroborate &&
        (!samePostal.length || samePostal.some((r) => r[0] !== evidence?.locality))
      )
        return [];
      return [
        {
          ...result({ ...q, street }, row, codes),
          street_variant: true,
          ...(corroborate
            ? {
                locality_evidence:
                  "municipio_logradouro_cep_localidade.parquet:" + samePostal[0][6],
              }
            : {}),
        },
      ];
    });
  });
  // A weaker spelling link needs a single exact number, even with a result limit of one.
  if (edgeOnly && matches.length !== 1) return [];
  return matches.sort(
    (a, b) =>
      Number(b.formatted_address.startsWith(type + " ")) -
        Number(a.formatted_address.startsWith(type + " ")) ||
      a.dispersion - b.dispersion ||
      b.observations - a.observations,
  );
}

type LocalRow = [string, string, number, number, number, number, number, number];

const districtPrefixes: Record<string, string> = {
  JD: "JARDIM",
  VL: "VILA",
  PQ: "PARQUE",
  RES: "RESIDENCIAL",
  CONJ: "CONJUNTO",
  STA: "SANTA",
  STO: "SANTO",
};

// Census localities and administrative districts are not interchangeable.
// Use a positive match on the whole field only, without inferring a CEP.
export async function resolveLocality(
  db: Database,
  q: Query,
  locality: string,
  cep: string | undefined,
  codes: boolean,
) {
  const key = [q.uf, q.city, q.street, q.number].join("|");
  const hits = await db.entries.lookup.many([key]);
  const rows: LocalRow[] = hits.flatMap(({ v }) => JSON.parse(v));
  // Bairro may be a literal part of the official name. Prefer it as written.
  const same = rows.some(([name]) => name === locality);
  const short = (value: string) => value.replace(/^BAIRRO /, "");
  // An abbreviated prefix can itself be the official spelling. Never
  // retry a postal conflict under a different interpretation.
  const exactShort = rows.some(([name]) => short(name) === short(locality));
  const target = exactShort
    ? short(locality)
    : short(locality).replace(/^[A-Z]+(?= )/, (w) => districtPrefixes[w] ?? w);
  return rows
    .filter(
      ([name, postal]) =>
        (same ? name === locality : short(name) === target) &&
        (!cep || postal.replace("-", "") === cep),
    )
    .sort((a, b) => a[5] - b[5] || b[4] - a[4] || a[6] - b[6])
    .map(([name, postal, y, x, count, spread, line, city]) => ({
      ...result(
        q,
        [q.number, Number(postal.replace("-", "")), y, x, count, spread, line, city],
        codes,
      ),
      source_record: "municipio_logradouro_numero_cep_localidade.parquet:" + line,
      locality: name,
    }));
}

type StreetQuery = Pick<Query, "street" | "city" | "uf">;
type ClusterRow = [string | null, string, number, number, number, number, number, number];

export function unnumbered(street: string, city: string, uf: string): StreetQuery | undefined {
  if (!states.has(uf) || !city || !street || /^(?:CAIXA POSTAL|CP )|\bKM\b/.test(street)) return;
  return { street: street.replace(/^[A-Z]+/, (w) => types[w] ?? w), city, uf };
}

export async function cluster(
  db: Database,
  q: StreetQuery,
  locality: string,
  cep: string | undefined,
  codes: boolean,
) {
  if ((!locality && !cep) || /\b(?:SEM NOME|SEM DENOMINACAO)\b/.test(q.street)) return [];
  const key = [q.uf, q.city, q.street].join("|");
  const hits = await db.entries.lookup.many([key]);
  const eligible: ClusterRow[] = hits
    .flatMap(({ v }) => JSON.parse(v))
    .filter((r: ClusterRow) => (!cep || r[1] === cep) && (!locality || r[0] === locality));
  // Resolve ambiguity before testing precision. A diffuse competitor still counts.
  if (eligible.length !== 1) return [];
  const [name, postal, latitude, longitude, observations, dispersion, line, city] = eligible[0];
  if (observations < 2 || dispersion > 50) return [];
  return [
    {
      formatted_address: [q.street, name, q.city + " - " + q.uf].filter(Boolean).join(", "),
      latitude,
      longitude,
      observations,
      dispersion,
      match_level: "street",
      coordinates_level: "street_cluster",
      source_record: "municipio_logradouro_cep_localidade.parquet:" + line,
      ...(codes
        ? { codes: { municipality_code: String(city), state: q.uf, postal_code: postal } }
        : {}),
    },
  ];
}
