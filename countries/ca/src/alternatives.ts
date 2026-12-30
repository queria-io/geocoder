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
