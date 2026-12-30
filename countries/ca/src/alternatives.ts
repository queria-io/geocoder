// Resolve a street within the supplied locality. Never replace a different number.
const words =
  "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(
    " ",
  );
const directions = / (?:n|s|e|w|ne|sw|nw|se)$/;
const types =
  / (?:st|ave|rd|ln|dr|cres|blvd|ct|cir|terr|pl|way|trl|hwy|bay|cove|pkwy|park|rue|ch|walk|close)$/;
const leading = /^(?:rue|ch|av|ave|blvd|rg|rte|mtee) /;
const digits = (x: string) => x.match(/\d+/g)?.join("/") ?? "";
const compact = (s: string) => s.replaceAll(" ", "");
function oneEdit(a: string, b: string) {
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1)
    return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return (
    a.slice(i + Number(a.length >= b.length)) ===
    b.slice(i + Number(b.length >= a.length))
  );
}
export function alternatives(
  street: string,
  ordinal: (s: string) => string | undefined,
) {
  const out = new Map<string, string>();
  const add = (s: string, why: string) => {
    if (s && s !== street && !out.has(s)) out.set(s, why);
  };
  const [first, ...rest] = street.split(" ");
  const value = words.indexOf(first) + 1;
  if (value) {
    const num = [String(value), ...rest].join(" ");
    add(num, "ordinal");
    add(ordinal(num)!, "ordinal");
  }
  if (first === "pth") add("provincial trunk hwy " + rest.join(" "), "highway");
  if (first === "pr") add("provincial rd " + rest.join(" "), "highway");
  if (first === "hwy") add(rest.join(" ") + " hwy", "highway");
  if (first === "rd") add(rest.join(" ") + " rd", "road_order");
  if (first === "rue" || first === "ch")
    add(rest.join(" ") + " " + first, "type_order");
  if (directions.test(street))
    add(street.replace(directions, ""), "direction_omitted");
  if (types.test(street)) add(street.replace(types, ""), "type_omitted");
  if (leading.test(street)) add(street.replace(leading, ""), "type_omitted");
  return out;
}

export function similarity(query: string, candidate: string) {
  if (candidate === query || digits(query) !== digits(candidate)) return;
  if (compact(query) === compact(candidate)) return "spacing";
  const dir = (s: string) => s.match(directions)?.[0] ?? "";
  if (dir(query) && dir(candidate) && dir(query) !== dir(candidate)) return;
  const base = (s: string) => s.replace(directions, "");
  if (base(query) === base(candidate)) return "direction";
  if (dir(query) !== dir(candidate)) return;
  const name = (s: string) => base(s).replace(types, "").replace(leading, "");
  const left = name(query),
    right = name(candidate);
  if (compact(left) === compact(right)) return "street_type";
  if (
    oneEdit(compact(left), compact(right)) &&
    query.replace(left, "") === candidate.replace(right, "")
  )
    return "spelling";
}

// Use the same validated ordinal suffixes in both spelling directions.
export function numberedForms(
  street: string,
  ordinal: (s: string) => string | undefined,
) {
  const [head, ...tail] = street.split(" ");
  if (!tail.length) return [];
  const plain = ordinal(street);
  const index = words.indexOf(head);
  const n = index >= 0 ? index + 1 : plain ? parseInt(head, 10) : NaN;
  if (!(n >= 1 && n <= words.length) || head.startsWith("0")) return [];
  const number = [String(n), ...tail].join(" ");
  const labels = new Set([
    number,
    ordinal(number)!,
    [words[n - 1], ...tail].join(" "),
  ]);
  for (const label of labels)
    if (directions.test(label)) labels.add(label.replace(directions, ""));
  labels.delete(street);
  return [...labels];
}

// Variant street names retain the suffix and cannot reverse a bearing.
export function civicVariation(a: string, b: string) {
  if (digits(a) !== digits(b)) return;
  const dirA = a.match(directions)?.[0],
    dirB = b.match(directions)?.[0];
  if (dirA && dirB && dirA !== dirB) return;
  const x = a.replace(directions, ""),
    y = b.replace(directions, "");
  if (compact(x) === compact(y)) return "spacing";
  const stemA = compact(x.replace(types, "")),
    stemB = compact(y.replace(types, ""));
  if (stemA.length < 5 || dirA !== dirB) return;
  if (
    stemA.length !== stemB.length ||
    x.match(types)?.[0] !== y.match(types)?.[0]
  )
    return;
  const i = [...stemA].findIndex((c, j) => c !== stemB[j]);
  if (
    i >= 0 &&
    stemA[i] === stemB[i + 1] &&
    stemA[i + 1] === stemB[i] &&
    stemA.slice(i + 2) === stemB.slice(i + 2)
  )
    return "transposition";
}

// Only expand labels whose street order and compass direction are unambiguous.
export function localLabels(street: string) {
  const out = new Map<string, string>();
  for (const [a, b] of [
    ["cl", "close"],
    ["point", "pt"],
    ["bay", "baie"],
    ["crt", "ct"],
    ["cove", "cv"],
    ["park", "pk"],
  ]) {
    const re = new RegExp(
      " (" + a + "|" + b + ")(?= (?:n|s|e|w|ne|se|nw|sw)$|$)",
    );
    if (re.test(street))
      out.set(
        street.replace(re, (_, word) => " " + (word === a ? b : a)),
        "street_type",
      );
  }
  const french = street.match(
    /^(baie|place|pl|croissant|avenue|ave|boul|blvd) (.+)$/,
  );
  if (french) {
    const [, type, name] = french;
    const suffix =
      type === "baie" ? "bay" : type === "croissant" ? "cres" : type;
    out.set(name + " " + suffix, "type_order");
    if (type === "baie") out.set(name, "type_omitted");
  }
  const prefix = street.match(/^(n|s|e|w|ne|nw|se|sw) (.+)$/);
  if (prefix && types.test(prefix[2]) && !/^\d/.test(prefix[2])) {
    out.set(prefix[2] + " " + prefix[1], "direction_order");
  }
  if (/^ma?c[a-z]{3,}/.test(street))
    out.set(
      street.replace(/^ma?c/, street.startsWith("mac") ? "mc" : "mac"),
      "spelling",
    );
  return out;
}

export function withDirection(labels: string[], candidate: string) {
  return (
    directions.test(candidate) &&
    labels.includes(candidate.replace(directions, ""))
  );
}

// Use these weaker variants only for exact civic points after normal lookup fails.
export function bilingualForms(street: string) {
  const forms = new Map<string, string>();
  const bearing = street.match(directions)?.[0] ?? "";
  const base = street.replace(directions, "");
  const add = (label: string, reason: string) => {
    if (label && label !== base) forms.set(label + bearing, reason);
  };
  const leadingType = base.match(/^(baie|chem|ch|prom|promenade) (.+)$/);
  if (leadingType) {
    const [, type, name] = leadingType;
    add(name + " " + type, "type_order");
    if (type === "baie") {
      add(name.replace(/ ave$/, "") + " bay", "bilingual_type");
    } else if (type === "chem" || type === "ch") {
      const road = name.replace(/ rd$/, "");
      add(road + " rd", "bilingual_type");
      add(road.replace(/ pt$/, " point") + " rd", "bilingual_type");
    } else add(name + " dr", "bilingual_type");
  }
  if (/ (prom|promenade)$/.test(base))
    add(base.replace(/ (prom|promenade)$/, " dr"), "bilingual_type");
  if (/^ste /.test(base)) add(base.replace(/^ste /, "st "), "saint_form");
  if (!bearing && /^(n|s|e|w) [a-z]/.test(base) && types.test(base))
    add(base.slice(2), "direction_omitted");
  return forms;
}

// Assessment labels may abbreviate a surveyed road allowance or put a
// provincial route number before its class. Preserve any supplied bearing.
export function roadForms(street: string) {
  const out = new Map<string, string>();
  const bearing = street.match(directions)?.[0] ?? "";
  const base = street.replace(directions, "");
  if (
    /^(government|govt|gov t) (rd allow(ance)?|rd allwce|rd allnce|allowance rd)( rd)?$/.test(
      base,
    )
  ) {
    for (const name of [
      "government allowance rd",
      "government rd allowance",
      "government rd",
    ]) {
      out.set(name + bearing, "road_allowance");
    }
  }
  const highway = base.match(/^(\d+) (hwy|pth|pr|rd)$/);
  if (highway) {
    const [, n, type] = highway;
    if (type === "hwy") out.set("hwy " + n + bearing, "highway");
    if (type === "pth")
      out.set("provincial trunk " + n + " hwy" + bearing, "highway");
    if (type === "pr" || type === "rd")
      out.set("provincial " + n + " rd" + bearing, "highway");
  }
  out.delete(street);
  return out;
}

// Recover a split first word (including a tokenized apostrophe). Do not
// combine numbers, leading directions, or a street name with its type.
export function joinedName(street: string) {
  const parts = street.match(/^([a-z]{2,}) ([a-z]{2,}) (.+)$/);
  if (
    !parts ||
    leading.test(street) ||
    !types.test(street.replace(directions, ""))
  )
    return;
  return parts[1] + parts[2] + " " + parts[3];
}
