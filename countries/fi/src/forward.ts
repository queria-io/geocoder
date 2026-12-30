import type { Read } from "./store";
export const norm = (s: string) =>
  s
    .normalize()
    .toLowerCase()
    .replace(/[^a-z0-9åäöšžéüáčđŋŧ-]/g, "");
export function result(
  [id, street, h, pc, town, stad, mun, lat, lng]: string[],
  codes: boolean,
) {
  return {
    source_id: id,
    matched_address: [street, h, pc, town || stad].filter(Boolean).join(" "),
    latitude: Number(lat),
    longitude: Number(lng),
    match_level: "house_number",
    coordinates_level: "building",
    ...(codes ? { codes: { postal_code: pc, municipality: mun } } : {}),
  };
}
export function parse(address: string) {
  const s = address
    .normalize()
    .trim()
    .replace(/[–—]/g, "-")
    .replace(/[,\s]+/g, " ")
    .replace(/ (?:suomi|finland)$/i, "");
  const m = s.match(
    /^(.+?)\s+(\d+[a-z]?(?:-\d+[a-z]?)?)(?:\s+([a-z]))?(?:\s+(?:FI-|AX-)?(\d{5}))?(?:\s+(.+))?$/i,
  );
  if (!m || /^(PL|PB|PO BOX)$/i.test(m[1])) return;
  return {
    key: "a:" + norm(m[1]) + ":" + norm(m[2] + (m[3] || "")),
    pc: m[4],
    city: norm(m[5] || ""),
  };
}
export async function forward(
  read: Read,
  address: string,
  codes: boolean,
  limit: number,
) {
  const q = parse(address);
  const rows = q
    ? (await read([q.key])).filter(
        (r) =>
          (!q.pc || r[3] === q.pc) &&
          (!q.city || [r[4], r[5]].some((s) => s && norm(s) === q.city)),
      )
    : [];
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return {
    address,
    ambiguous: rows.length > 1,
    results: rows.slice(0, limit).map((r) => result(r, codes)),
  };
}
