import { street } from "./parse";
const directions = /^(?:N|S|E|W|NE|NW|SE|SW)$/;
const suffix = new Set(
  "ALY AVE BLVD CIR CT DR EXPY FWY HWY LN LOOP PKWY PL PLZ RD SQ ST TER TRCE TRL TPKE WAY PIKE PATH XING WALK CV RUN PT BND HL RDG".split(" "),
);
export function missingTypes(road: string) {
  const parts = split(road);
  return parts.route || parts.type || directions.test(road.split(" ").at(-1)!) ? [] : [...suffix];
}
const forms: Record<string, string> = {
  AV: "AVE",
  STR: "ST",
  BOUL: "BLVD",
  BLV: "BLVD",
  PKY: "PKWY",
  PKWAY: "PKWY",
  PLAZA: "PLZ",
  ALLEY: "ALY",
  FREEWAY: "FWY",
  EXPRESSWAY: "EXPY",
  TURNPIKE: "TPKE",
  TRAIL: "TRL",
  TRAILS: "TRL",
  CROSSING: "XING",
  MOUNT: "MT",
  SAINT: "ST",
  HIGHWY: "HWY",
  HGHWY: "HWY",
  HY: "HWY",
  DRIV: "DR",
  LA: "LN",
};
function split(name: string) {
  const parts = name
    .replace(/['’]/g, "")
    .replace(/[.,]/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => forms[w] ?? w);
  let dir = "",
    type = "";
  if (parts.length > 1 && directions.test(parts[0])) dir = parts.shift()!;
  if (parts.length > 1 && directions.test(parts.at(-1)!)) dir += parts.pop()!;
  let body = parts.join(" ").replace(/^(CO|COUNTY|STATE|ST) (?:RD|ROAD) /, "$1 ");
  body = body
    .replace(/^(?:FARM (?:TO )?MARKET|FARM TO MARKET ROAD) /, "FM ")
    .replace(/^(?:[A-Z]+ )+(HWY|RTE) (\d+[A-Z]?)$/, "$1 $2");
  if (/^(US|STATE|CO|ST|COUNTY) /.test(parts.join(" ")))
    body = parts.join(" ").replace(/^(CO|COUNTY|STATE|ST) (?:RD|ROAD) /, "$1 ");

  const route = body.match(
    /^(?:(?:US|STATE|ST|CO|COUNTY|FM|SR|CR|RT|RTE|SH|HWY|ROUTE|I|INTERSTATE)[ -]+)+(\d+[A-Z]?)\b/,
  );
  if (route) {
    const authority = body.split(/[ -]/)[0];
    type =
      (
        {
          CO: "CR",
          COUNTY: "CR",
          STATE: "SR",
          SH: "SR",
          ST: "SR",
          INTERSTATE: "I",
          RTE: "HWY",
          ROUTE: "HWY",
          RT: "HWY",
        } as Record<string, string>
      )[authority] ?? authority;
    body = route[1];
  } else {
    if (parts.length > 1 && suffix.has(parts.at(-1)!)) type = parts.pop()!;
    body = parts
      .join("")
      .replace(/-/g, "")
      .replace(/^(\d+)(?:ST|ND|RD|TH)$/, "$1");
  }
  return { body, dir, type, route: !!route };
}
type Parts = ReturnType<typeof split>;
function edits(a: string, b: string, cap: number) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > cap) return Infinity;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let min = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + Number(a[i - 1] !== b[j - 1]));
      min = Math.min(min, row[j]);
    }
    if (min > cap) return Infinity;
    prev = row;
  }
  return prev[b.length];
}
function cost(a: Parts, b: Parts) {
  if (!a.body || a.route !== b.route) return Infinity;
  // Changing a route or numbered street would change its identity.
  if (a.body.replace(/\D/g, "") !== b.body.replace(/\D/g, "")) return Infinity;
  const budget = Math.min(2, Math.floor(Math.min(a.body.length, b.body.length) / 4));
  const diff = edits(a.body, b.body, budget);
  if (diff > budget) return Infinity;
  const modifier = (x: string, y: string) => (x === y ? 0 : x && y ? 2 : 1);
  if (a.route && a.type !== b.type && a.type !== "HWY" && b.type !== "HWY") return Infinity;
  return diff * 3 + modifier(a.dir, b.dir) + modifier(a.type, b.type);
}
export function expand(name: string, names: string[], state?: string, modifierOnly = false) {
  const queries = [name];
  const compact = name.replace(/^([USCF]) ([SRM]) (?=\d)/, "$1$2 ");
  if (compact !== name && /^(US|SR|CR|FM) /.test(compact)) queries.push(compact);
  // State abbreviations used as highway designators only in their own state.
  if (state && /^[A-Z]{2}$/.test(state) && name.startsWith(state) && /^[ -]\d/.test(name.slice(2)))
    queries.push("SR " + name.slice(3));
  if (/^\d+[A-Z]? HWY$/.test(name)) queries.push("HWY " + name.split(" ")[0]);

  if (/^OLD /.test(name)) queries.push(name.slice(4));
  else if (name.split(" ").length > 1) queries.push("OLD " + name);

  // Keep the original as well as the span up to a secondary description.
  const primary = name.split(
    / (?:\(|\/ |#|BLDG |BUILDING |LOT |STE |SUITE |APT |UNIT |ROOM |PO BOX )/,
  )[0];
  if (primary !== name) queries.push(primary);
  const words = primary.split(" ");
  const end = words.findIndex((w, i) => i > 0 && suffix.has(w));
  if (end > 0 && end < words.length - 1 && !/^\d/.test(words[end + 1]))
    queries.push(words.slice(0, end + 1).join(" "));
  const parsed = queries.map(split);
  const candidates = new Map<string, number>();
  for (const raw of names) {
    const key = street(raw);
    if (key === name) continue;
    // A suffix can also be the final word of the proper name.
    if (!modifierOnly && !parsed[0].route && parsed[0].type &&
        key.startsWith(name + " ") && suffix.has(key.slice(name.length + 1))) {
      candidates.set(key, 1);
      continue;
    }
    const b = split(key);
    // With an inferred ZIP allow only a missing modifier on the literal name.
    if (modifierOnly && parsed[0].body !== b.body) continue;
    const score = modifierOnly
      ? cost(parsed[0], b)
      : Math.min(...parsed.map((a, i) => cost(a, b) + (i ? 2 : 0)));
    if (modifierOnly && score > 1) continue;
    if (Number.isFinite(score)) candidates.set(key, score);
  }
  // Bound extra SDB keys for common short names.
  return [...candidates].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).slice(0, 12);
}

// Check both positions so a prefix cannot silently compete with a suffix.
export function directionNames(road: string) {
  const parts = split(road);
  if (parts.route || parts.dir || !parts.type) return [];
  // Only consider a complete street number, never a grid or a fraction.
  if (!/^[A-Z]+$/.test(parts.body) && !/^\d+(?:ST|ND|RD|TH)? (?:ST|AVE)$/.test(road)) return [];
  return ["N", "E", "S", "W", "NE", "NW", "SE", "SW"].flatMap((d) => [
    d + " " + road, road + " " + d,
  ]);
}

export function prefixDirection(road: string) {
  const words = road.split(" ");
  const last = words.pop()!;
  if (!directions.test(last) || words.length < 2 || directions.test(words[0])) return;
  return last + " " + words.join(" ");
}
