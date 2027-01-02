// bpost short forms. Keep whitespace until the type has been identified.
const prefixes = new Map([
  ["av", "avenue"],
  ["bd", "boulevard"],
  ["pl", "place"],
  ["rte", "route"],
  ["sq", "square"],
  ["zi", "zone industrielle"],
  ["chee", "chaussée"],
  ["imp", "impasse"],
]);
const endings = new Map([
  ["str", ["straat", "strasse"]],
  ["ln", ["laan"]],
  ["pl", ["plein", "platz"]],
  ["stwg", ["steenweg"]],
  ["all", ["allee"]],
]);

export function expandedStreets(name: string): string[] {
  const lower = name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const first = lower.match(/^(av|bd|pl|rte|sq|z\.?i|chee|imp)\.?\s+(.+)$/);
  const last = lower.match(/^(.+?)(str|ln|pl|stwg|all)\.?$/);
  const expanded = last
    ? endings.get(last[2])!.map((word) => last[1] + word)
    : [];
  if (first)
    expanded.push(prefixes.get(first[1].replace(".", "")) + " " + first[2]);
  return expanded;
}

// One adjacent swap of distinct letters. Never transpose digits.
export function transposed(a: string, b: string) {
  if (a.length !== b.length || a.length < 6) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return (
    i + 1 < a.length &&
    /^[a-z]{2}$/.test(a.slice(i, i + 2)) &&
    a[i] === b[i + 1] &&
    a[i + 1] === b[i] &&
    a.slice(i + 2) === b.slice(i + 2)
  );
}
