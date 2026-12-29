const countries = new Map([
  ["ENGLAND", "England"],
  ["SCOTLAND", "Scotland"],
  ["ALBA", "Scotland"],
  ["WALES", "Wales"],
  ["CYMRU", "Wales"],
]);

export function parseUnit(address) {
  const value = address.normalize("NFKC").toUpperCase().trim();
  if (/\b(?:P\.?\s*O\.?\s*BOX|POST OFFICE BOX|BFPO|FREEPOST)\b/.test(value)) return null;
  const pattern = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[ABD-HJLNP-UW-Z]{2}\b/g;
  const matches = [...value.matchAll(pattern)];
  if (matches.length !== 1) return null;
  const [match] = matches;
  const code = match[0].replace(/\s/g, "");
  if (/^(BT|GY|JE|IM|BF)/.test(code)) return null;
  const tail = value
    .slice(match.index + match[0].length)
    .replace(/[\s,.]+/g, " ")
    .trim()
    .replace(/(?:^| )(?:UNITED KINGDOM|UK|GB|GREAT BRITAIN)$/, "");
  if (tail && !countries.has(tail)) return null;
  return { code, country: countries.get(tail), before: value.slice(0,match.index) };
}

export function postal(address) {
  return parseUnit(address)?.code ?? null;
}

export function agrees(parsed, country) {
  return !parsed.country || parsed.country === country;
}
