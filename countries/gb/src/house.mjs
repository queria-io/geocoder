// Do not expand initial St, translate a name or discard a number suffix.
const endings = new Map(
  Object.entries({
    RD: "ROAD",
    ST: "STREET",
    LN: "LANE",
    AVE: "AVENUE",
    SQ: "SQUARE",
    PL: "PLACE",
    TER: "TERRACE",
    CRES: "CRESCENT",
    DR: "DRIVE",
  }),
);
function clean(value) {
  return value
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[’']/g, "")
    .replaceAll(".", "")
    .trim()
    .replace(/\s+/g, " ");
}
function key(number, street) {
  return number + " " + street.replace(/\b[A-Z]+$/, (last) => endings.get(last) ?? last);
}
const single = /^(\d+[A-Z]?),? ([\p{L} -]+)$/u;
export function designation(title, country, community) {
  const parts = clean(title)
    .replace(/^(\d+[A-Z]?),\s*/, "$1 ")
    .split(/\s*,\s*/);
  if (parts.length !== (country === "Scotland" ? 2 : 1)) return null;
  const m = single.exec(parts[0]);
  if (!m || /\b(AND|TO|INCLUDING|WITH|RAILINGS|ADJOINING|FORMERLY)\b/.test(m[2])) return null;
  const locality = parts[1] ?? clean(community);
  if (locality && !/^[\p{L} -]+$/u.test(locality)) return null;
  return { k: key(m[1], m[2]), locality };
}
export function house(address, parsed) {
  // Unrecognized codes, PO boxes, number ranges and multipart premises must not
  // accidentally become a no-postcode query.
  const prefix = parsed ? parsed.before : address;
  // The listing authority often separates the house number with a comma.
  const parts = clean(prefix)
    .replace(/^(\d+[A-Z]?),\s*/, "$1 ")
    .replace(/[, ]+$/, "")
    .split(/\s*,\s*/);
  const m = single.exec(parts.shift());
  if (!m || parts.some((p) => !p || !/^[\p{L} -]+$/u.test(p))) return null;
  const place = parts[0] ?? "";
  if (!parsed && (!place || parts.length !== 1)) return null;
  return { k: key(m[1], m[2]), place };
}

// Register-only addresses have comma-separated components. Keep all components
// so a unit or named property cannot be silently reduced to its parent.
export function compound(address, parsed) {
  const parts = clean(parsed ? parsed.before : address)
    .replace(/[, ]+$/, "")
    .split(/\s*,\s*/);
  const place = parts.pop();
  if (parts.length === 1 && /^\d+-\d+ [\p{L} -]+$/u.test(parts[0]) && /^[\p{L} -]+$/u.test(place))
    return { k: "Q:" + parts[0], place };
  if (
    parts.length === 1 &&
    /^[A-Z][A-Z -]* [A-Z][A-Z -]*$/.test(parts[0]) &&
    /^[A-Z][A-Z -]*$/.test(place) &&
    !/^(FLAT|UNIT|APT|APARTMENT|ROOM|PO BOX)\b/.test(parts[0])
  )
    return { k: "N:" + parts[0] + "|" + place, place };
  if (!place || !/^[\p{L} -]+$/u.test(place) || parts.length < 2 || parts.length > 3) return null;
  if (parts.some((s) => !/^[\p{L}\d &/-]+$/u.test(s) || !/[\p{L}\d]/u.test(s))) return null;
  return { k: "Q:" + parts.join(", "), place };
}

// A second locality is not evidence in its own right. Require the number,
// street and one of the two localities to select a single council point.
export function twoPlaces(address) {
  const parts = clean(address).split(/\s*,\s*/);
  if (parts.length !== 3 || parts[1] === parts[2]) return null;
  const places = parts.slice(1);
  if (
    places.some(
      (p) =>
        !/^\p{L}[\p{L} -]*$/u.test(p) ||
        /\b(FLAT|UNIT|APT|APARTMENT|ROOM|PO BOX|FLOOR|SUITE|BLOCK)\b/.test(p),
    )
  )
    return null;
  const input = house(parts[0] + ", " + parts[1], null);
  return input && { k: input.k, places };
}

// Only peel alphabetic locality components. Do not turn a flat or range into
// a numbered premise. Keep literal and expanded suffixes as separate queries.
export function streetInput(address) {
  const parts = clean(address)
    .replace(/^(\d+[A-Z]?),\s*/, "$1 ")
    .split(/\s*,\s*/);
  const line = parts.shift();
  if (
    !parts.length ||
    parts.length > 4 ||
    parts.some(
      (s) =>
        !/^\p{L}[\p{L} -]*$/u.test(s) ||
        /\b(FLAT|UNIT|APT|APARTMENT|ROOM|FLOOR|SUITE|BLOCK|PO BOX|BFPO|FREEPOST)\b/.test(s),
    )
  )
    return null;
  const m = /^(?:(\d+[A-Z]?) )?(\p{L}[\p{L} -]*)$/u.exec(line);
  if (!m || /\b(FLAT|UNIT|APT|APARTMENT|PO BOX|POST OFFICE BOX|BFPO|FREEPOST)\b/.test(m[2]))
    return null;
  const streets = new Set([m[2], key("", m[2]).trim()]);
  const keys = [];
  // A nested locality before a town can distinguish two streets of one name.
  for (let i = 1; i < parts.length; i++) {
    if (parts[i - 1] === parts[i]) continue;
    for (const street of streets) keys.push("D:" + street + "|" + parts[i - 1] + "|" + parts[i]);
  }
  for (const place of new Set(parts)) {
    for (const street of streets) {
      const label = street + "|" + place;
      if (m[1]) keys.push("H:" + m[1] + " " + label);
      keys.push("S:" + label);
    }
  }
  return { keys, number: m[1] ?? null };
}

// Preserve both numeric roles. A leading flat marker may be attached to its
// identifier, but a bare number is never promoted to a flat.
export function unitVariant(label) {
  const match = /^(FLAT|APT|APARTMENT)\s*(ONE|TWO|\d+[A-Z]?)\s*,?\s+(\d+[A-Z]?) ([\p{L} -]+), (.+)$/u.exec(
    clean(label).replace(/\s*,\s*/g, ", "),
  );
  if (!match) return null;
  const [, type, flat, number, street, place] = match;
  const id = flat === "ONE" ? "1" : flat === "TWO" ? "2" : flat;
  return (type === "APT" ? "APARTMENT" : type) + " " + id + ", " + key(number, street) + ", " + place;
}

export function homeLabels(label) {
  const raw = clean(label).replace(/\s*,\s*/g, ", ");
  const variants = [raw];
  const unit = unitVariant(raw);
  if (unit) variants.push(unit);
  const parts = raw.split(", ");
  if (parts.length > 1 && /^\d+[A-Z]? /.test(parts[0])) {
    parts[0] = parts[0].replace(/\b[A-Z]+$/, (word) => endings.get(word) ?? word);
    variants.push(parts.join(", "));
  }
  return [...new Set(variants.map(x => x.replace(/, */g, " ").trim()))];
}

// Asset records include the city. Do not drop a supplied district or unit.
export function estateKey(label, postcode) {
  const value = clean(label).replace(/\s*,\s*/g, ", ");
  if (!/^(?:\d+[A-Z]? |FLAT [A-Z0-9]+(?: |,))/.test(value)) return null;
  const parts = value.split(", ");
  if (parts.length === 1 && postcode?.startsWith("BS")) parts.push("BRISTOL");
  const city = parts.at(-1);
  if (city !== "BRISTOL" && city !== "NOTTINGHAM") return null;
  if (postcode && !postcode.startsWith(city === "BRISTOL" ? "BS" : "NG")) return null;
  return parts.join(", ");
}

// Preserve the order of the council locality and the surrounding place.
// A unit or street is never stripped to obtain a shorter property name.
export function namedContext(address, towns) {
  const parts = clean(address).split(/\s*,\s*/);
  if (parts.length !== 3) return;
  const [name, place, outer] = parts;
  if (place === outer || !towns.has(place) || !towns.has(outer)) return;
  if (/\b(FLAT|UNIT|APT|APARTMENT|ROOM|FLOOR|SUITE|BLOCK|PO BOX|BFPO|FREEPOST)\b/.test(name)) return;
  const short = compound(name + ", " + place, null);
  if (short?.k.startsWith("N:")) return "T:" + short.k.slice(2) + "|" + outer;
}

// This is only a read gate. The W/Y index enforces register-wide uniqueness,
// residential classification and conflicts with streets and place names.
export function singleHouseName(address, towns) {
  const parts = clean(address).split(/\s*,\s*/);
  if (parts.length !== 2 && parts.length !== 3) return;
  const [name, place, outer] = parts;
  if (!/^[A-Z]{4,}$/.test(name) || !towns.has(place)) return;
  if (parts.length === 3 && (!towns.has(outer) || place === outer)) return;
  return (parts.length === 2 ? "W:" : "Y:") + parts.join("|");
}
