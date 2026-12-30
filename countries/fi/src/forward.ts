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
    .replace(/ (?:suomi|finland)$/i, "")
    // A staircase followed by a unit is separate from a subdivision.
    .replace(/(\d[a-z]?) [a-z] ?\d{1,4}(?= |$)/i, "$1");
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
  fallback = false,
) {
  const q = parse(address);
  const rows = q
    ? (await read([q.key])).filter(
        (r) =>
          (!q.pc || r[3] === q.pc) &&
          (!q.city || [r[4], r[5]].some((s) => s && norm(s) === q.city)),
      )
    : [];
  if (!rows.length && fallback && q?.pc) {
    const street = q.key.split(":")[1];
    const anchors = (await read(["r:" + street + ":" + q.pc])).filter(
      (r) => !q.city || [r[4], r[5]].some((s) => s && norm(s) === q.city),
    );
    anchors.sort((a, b) => a[0].localeCompare(b[0]));
    return {
      address,
      ambiguous: anchors.length > 1,
      results: anchors.slice(0, limit).map((r) => ({
        ...result(r, codes),
        match_level: "street",
        coordinates_level: "street",
        evidence: { method: "nearest_observed_building_to_street_mean" },
      })),
    };
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  // A repeated house identifier can cover a group of buildings.
  // Return the actual point nearest the group mean, never a synthetic point.
  if (
    rows.length > 2 &&
    rows.every((r) => r[3] === rows[0][3] && r[6] === rows[0][6])
  ) {
    const mean = (i: number) =>
      rows.reduce((sum, r) => sum + Number(r[i]), 0) / rows.length;
    const lat = mean(7),
      lng = mean(8),
      scale = Math.cos((lat * Math.PI) / 180);
    const d = (r: string[]) =>
      (Number(r[7]) - lat) ** 2 + ((Number(r[8]) - lng) * scale) ** 2;
    rows.sort((a, b) => d(a) - d(b));
  }
  if (
    rows.length > 1 &&
    rows.every((r) => r[6] === rows[0][6] && r[3] === rows[0][3])
  ) {
    rows.sort((a, b) => Number(b[9] === "1") - Number(a[9] === "1"));
  }
  return {
    address,
    ambiguous: rows.length > 1,
    results: rows
      .slice(0, limit)
      .map((r) => ({
        ...result(r, codes),
        ...(r[10]
          ? {
              evidence: {
                source: "Syke Ryhti open_building",
                building_key: r[10],
                has_dwelling: true,
              },
            }
          : {}),
      })),
  };
}
