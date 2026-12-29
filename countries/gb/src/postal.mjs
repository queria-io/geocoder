export function postal(address) {
  const value = address.normalize("NFKC").toUpperCase().trim();
  if (/\b(?:P\.?\s*O\.?\s*BOX|POST OFFICE BOX|BFPO|FREEPOST)\b/.test(value)) return null;
  const pattern = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[ABD-HJLNP-UW-Z]{2}\b/g;
  const matches = [...value.matchAll(pattern)];
  if (matches.length !== 1) return null;
  const [match] = matches;
  const tail = value.slice(match.index + match[0].length);
  if (!/^[\s,.]*(?:(?:UNITED KINGDOM|UK|GB|GREAT BRITAIN)[\s,.]*)?$/.test(tail)) return null;
  const code = match[0].replace(/\s/g, "");
  return /^(BT|GY|JE|IM|BF)/.test(code) ? null : code;
}
