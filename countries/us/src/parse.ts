import regions from "./states.json";
import aliases from "./aliases.json";
const states = new Set(
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU MP AS AA AE AP".split(
    " ",
  ),
);
export const clean = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\p{M}.]/gu, "")
    .toUpperCase()
    .trim()
    .replace(/\s+/g, " ");
export function street(raw: string) {
  const parts = clean(raw)
    .replace(/^(US|FM)[ -]+(ROUTE |HIGHWAY |HWY |RTE )?(\d)/, "$1 $3")
    .replace(/^STATE (ROUTE|HIGHWAY|HWY|RTE) /, "SR ")
    .replace(/^COUNTY (ROAD|RD|ROUTE) /, "CR ")
    .replace(/^(SR|CR)-/, "$1 ")
    .split(" ");
  const words: Record<string, string> = aliases;
  return parts
    .map((x, i) =>
      parts.length > 1 && (i === 0 || i >= parts.length - 2 || /(TH|FIRST|SECOND|THIRD)$/.test(x))
        ? (words[x] ?? x)
        : x,
    )
    .join(" ");
}
// Unqualified numbered routes can be recorded under either jurisdiction.
// The original name always wins and alternatives require the same ZIP.
export function routeNames(name: string) {
  const route = name.match(/^(?:(?:STATE|ST) )?(?:HWY|HIGHWAY|RT|ROUTE|RTE)[ -]+(\d+.*)$/);
  if (route)
    return /^(?:STATE|ST) /.test(name) ? ["SR " + route[1]] : ["SR " + route[1], "US " + route[1]];
  // A county road can use letters as its complete designation. Expand only
  // the road abbreviation, preserving the letters and the jurisdiction.
  const letters = name.match(/^(CR|CO RD) ([A-Z]+)$/);
  if (letters) return [(letters[1] === "CR" ? "CO RD " : "CR ") + letters[2]];
  const cr = name.match(/^CR (\d+.*)$/);
  if (cr) return ["CO RD " + cr[1], "CO RTE " + cr[1], "CO HWY " + cr[1]];
  const county = name.match(/^(?:CO|COUNTY) (?:ROAD|RD|ROUTE|RT|RTE|HWY)[ -]+(\d+.*)$/);
  return county ? ["CR " + county[1]] : [];
}
export function parse(raw: string) {
  let rest = clean(raw).replace(/,?\s+(USA|UNITED STATES)$/, "");
  const z = rest.match(/(?:^|[ ,])(\d{5})(?:-?\d{4})?$/);
  if (z) rest = rest.slice(0, z.index).trim().replace(/,$/, "");
  for (const [name, code] of Object.entries(regions).sort(([a], [b]) => b.length - a.length)) {
    if (rest.endsWith(" " + name) || rest.endsWith("," + name)) {
      rest = rest.slice(0, -name.length) + code;
      break;
    }
  }
  const tail = rest.match(/(?:^|[ ,])([A-Z]{2})$/);
  const direction =
    tail &&
    / (ST|STREET|AVENUE|AVE|RD|ROAD|BLVD) (N|S|E|W|NE|NW|SE|SW)$/.test(rest) &&
    !rest.includes(",");
  const st = tail && !direction && states.has(tail[1]) ? tail[1] : "";
  if (st) rest = rest.slice(0, tail!.index).trim().replace(/,$/, "");
  rest = rest.replace(/(?:,?\s+(?:APT|UNIT|STE|SUITE|FLOOR|FL|ROOM)\s+|\s*#\s*)[\w-]+(?=,|$)/, "");
  const fields = rest
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const urb = fields.find((x) => x.startsWith("URB "));
  const line = fields.find((x) => /^(?:([A-Z]+|[A-Z] )\d|\d)/.test(x)) ?? fields[0] ?? "";
  const postal =
    /^(?:PO BOX|P O BOX|RR |RURAL ROUTE|HC |APO|FPO|DPO)/.test(line) ||
    ["AA", "AE", "AP"].includes(st);
  // Keep the grid separator. A hyphen before a fraction joins a
  // primary number to a fractional suffix instead.
  const civic = line
    .replace(/^(\d+)-(\d+\/\d+) /, "$1 $2 ")
    .replace(/^(\d+) +[-–] +(\d+) /, "$1-$2 ")
    .replace(/^([A-Z]) (\d+[A-Z]\d+) /, "$1$2 ");
  const num =
    postal || /^(?:[NSEW]{1,2} )?(?:\d+(?:ST|ND|RD|TH)\b).*\s(?:AND|&|@)\s/.test(line)
      ? null
      : civic.match(/^((?:[A-Z]+|[A-Z] )?\d+[A-Z\d-]*(?: \d+\/\d+)?) (.+)$/);
  const city = fields.length > 1 || (!num && !postal) ? (fields.at(-1) ?? "") : "";
  const ways = num ? [{ road: street(num[2]), city: city === line ? "" : city }] : [];
  if (num && !city) {
    const words = num[2].split(" ");
    for (let i = 1; i < words.length; i++)
      ways.push({ road: street(words.slice(0, i).join(" ")), city: words.slice(i).join(" ") });
  }
  return {
    st,
    zip: z?.[1] ?? "",
    house: num?.[1] ?? "",
    city: city === line && num ? "" : city,
    ways,
    postal,
    urb,
    line,
  };
}

// Only a standalone street number next to a street type can exchange
// cardinal and ordinal spelling. Route numbers and grid axes stay literal.
export function ordinalStreet(name: string) {
  const parts = name.match(
    /^((?:(?:N|S|W|E|NE|NW|SE|SW) )?)([1-9]\d*)(ST|ND|RD|TH)? (ST|AVE|CT|PL|TER|DR|LN|BLVD|WAY|RD|CIR)( (?:N|S|W|E|NE|NW|SE|SW))?$/,
  );
  if (!parts) return;
  const [, prefix, num, ending, type, direction = ""] = parts;
  const suffix = /1[123]$/.test(num)
    ? "TH"
    : (({ "1": "ST", "2": "ND", "3": "RD" } as Record<string, string>)[num.slice(-1)] ?? "TH");
  if (ending && ending !== suffix) return;
  return prefix + num + (ending ? "" : suffix) + " " + type + direction;
}

// Short fixed-width suffixes are only interpretations of the last token.
// Keep the literal road as a higher-priority key.
const shortSuffix: Record<string, string> = {
  AV: "AVE",
  WY: "WAY",
  BL: "BLVD",
  TE: "TER",
  CR: "CIR",
  HW: "HWY",
  AL: "ALY",
  BOUL: "BLVD",
  TERR: "TER",
  STR: "ST",
  DRV: "DR",
  PKY: "PKWY",
};
export function civicVariants(road: string) {
  const expanded = road.replace(/ ([A-Z]+)$/, (original, token) =>
    shortSuffix[token] ? " " + shortSuffix[token] : original,
  );
  const base = expanded.replace(/^((?:[NSEW]{1,2} )?)0+([1-9]\d*(?:ST|ND|RD|TH)? [A-Z]+)$/, "$1$2");
  const forms = new Set([expanded, base]);
  const other = ordinalStreet(base);
  if (other) forms.add(other);
  forms.delete(road);
  return forms;
}

// A state name can replace "State" on a numbered highway in its own state.
// Use the same normalization as the parsed street (e.g. North becomes N).
const stateNames = new Map(Object.entries(regions).map(([name, st]) => [st, street(name)]));
export function routePointNames(road: string, state: string) {
  const route = road.match(/^(.+) (\d+[A-Z]?)( (?:N|S|E|W|NE|NW|SE|SW))?$/);
  if (route) {
    const [, label, number, suffix = ""] = route;
    const prefix = label.match(/^(?:N|S|E|W|NE|NW|SE|SW|OLD) /)?.[0] ?? "";
    const tail = number + suffix;
    if (label === prefix + "TOWNSHIP RD" || label === prefix + "TOWNSHIP ROAD") return [prefix + "TR " + tail];
    if (label === prefix + "UNITED STATES ROUTE") return [prefix + "US " + tail];
    if (label === prefix + "US") return [street(prefix + "UNITED STATES HIGHWAY " + tail)];
    const jurisdiction = label.replace(/ (?:HIGHWAY|HWY|ROUTE|RTE)$/, "");
    if (jurisdiction !== label) {
      // A compass can also be part of the state name. Try the whole name first.
      const matches = (s: string) => s === stateNames.get(state) || s === state;
      if (matches(jurisdiction)) {
        const keys = ["SR " + tail];
        if (jurisdiction === state) keys.push(street(state + " " + number + " HIGHWAY" + suffix));
        return keys;
      }
      if (prefix && matches(jurisdiction.slice(prefix.length)))
        return [street(prefix + "STATE HIGHWAY " + tail)];
    }
  }
  const county = road.match(/^([NSEW] )?(?:CR|COUNTY RD|COUNTY HWY|CTH) ([A-Z]+)$/);
  if (county)
    return ["CR", "COUNTY HWY", "CTH"].map((type) => (county[1] ?? "") + type + " " + county[2])
      .filter((name) => name !== road);
  return [];
}

// Some address feeds replace the slash in a mixed number with a space.
// Require a proper fraction and keep every digit, the street type and any compass suffix.
export function fractionalStreet(road: string) {
  const parts = road.match(/^(\d+(?: \d+){1,5})(?: (\d+(?:ST|ND|RD|TH)))? ((?:ST|AVE)(?: (?:[NS][EW]?|[EW]))?)$/);
  if (!parts) return;
  const words = parts[1].split(" ");
  // A numbered street may carry a second mixed number or an ordinal.
  const ordinal = parts[2];
  const width = words.length === 6 ? 3 : words.length;
  if (width < 2 || width > 4) return;
  const names = [];
  while (words.length) {
    const group = words.splice(0, width);
    const denominator = group.pop()!;
    const numerator = group.pop()!;
    if (+numerator <= 0 || +numerator >= +denominator) return;
    names.push(...group, numerator + "/" + denominator);
  }
  return [...names, ordinal, parts[3]].filter(Boolean).join(" ");
}
