import { distanceM } from "../../../worker/src/nearby";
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
    staircase: m[3] && /^[A-Z]$/.test(m[3]) ? m[3] : undefined,
    pc: m[4],
    city: norm(m[5] || ""),
  };
}
// Measure the full filtered set before limit hides alternative buildings.
function candidates(rows: string[][]) {
  const first = rows[0];
  let farthest = 0;
  for (let i = 1; i < rows.length; i++) {
    const other = rows[i];
    farthest = Math.max(
      farthest,
      distanceM(
        Number(first[7]),
        Number(first[8]),
        Number(other[7]),
        Number(other[8]),
      ),
    );
  }
  return {
    ambiguous: rows.length > 1,
    candidate_count: rows.length,
    farthest_candidate_distance: first ? farthest : null,
  };
}

export function stripFloor(address: string) {
  // Only discard a labelled floor immediately before a supplied postcode.
  return address.replace(
    /[,\s]+\d{1,2}\.?\s+(?:krs\.?|kerros|vån\.?|våning)(?=[,\s]+(?:FI-|AX-)?\d{5}(?:[,\s]|$))/i,
    "",
  );
}
export function canRetryUnit(address: string) {
  if (stripFloor(address) !== address) return true;
  const q = parse(address);
  return Boolean(q?.pc && q.pc !== "00000" && q.city && q.staircase);
}

export async function forward(
  read: Read,
  address: string,
  codes: boolean,
  limit: number,
  fallback: boolean | "locality" | "unit" = false,
) {
  const line = fallback === "unit" ? stripFloor(address) : address;
  const q = parse(line);
  // Fetch both interpretations together, keeping the exact subdivision first.
  const probe =
    fallback === "unit" && q?.pc && q.pc !== "00000" && q.city && q.staircase;
  const numbered = q
    ? await read(probe ? [q.key, q.key.slice(0, -1)] : [q.key])
    : [];
  let matches = numbered.filter((r) => !q?.pc || r[3] === q.pc);
  let staircase = false;
  if (probe && matches.length) {
    const exact = matches.filter((r) => norm(r[2]) === q.key.split(":")[2]);
    if (exact.length) matches = exact;
    else staircase = true;
  }
  const anchorsFor = !matches.length && fallback === true && q?.pc;
  const retry = !matches.length && fallback === "locality" && q?.pc && q.city;
  const choices = anchorsFor
    ? await read(["r:" + q.key.split(":")[1] + ":" + q.pc])
    : retry
      ? numbered
      : matches;
  let rows = choices.filter(
    (r) => !q?.city || [r[4], r[5]].some((s) => s && norm(s) === q.city),
  );
  // A postcode conflict requires a literal postal locality and one destination.
  if (retry && rows.length) {
    const [, , , postal, , , municipality] = rows[0];
    if (
      !municipality ||
      !postal ||
      !/^\d{5}$/.test(postal) ||
      postal === "00000" ||
      rows.some((r) => r[3] !== postal || r[6] !== municipality)
    )
      rows = [];
  }
  // A supplied municipality may differ from the postal locality.
  const administrative =
    !retry && !rows.length && choices.length > 0 && !!q?.city;
  if (administrative && q) {
    const municipalities = await read(["m:" + q.city]);
    rows = choices.filter((r) =>
      municipalities.some(([code]) => r[6] === code),
    );
  }
  if (
    staircase &&
    rows.length &&
    (!rows[0][6] || rows.some((r) => r[6] !== rows[0][6]))
  )
    rows = [];
  if (anchorsFor) {
    const anchors = rows;
    anchors.sort((a, b) => a[0].localeCompare(b[0]));
    return {
      address,
      ...candidates(anchors),
      results: anchors.slice(0, limit).map((r) => ({
        ...result(r, codes),
        ...(administrative ? { locality_match: "municipality" } : {}),
        match_level: "street",
        coordinates_level: "street",
        evidence: {
          method: "nearest_observed_building_to_street_mean",
          administrative,
        },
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
    ...candidates(rows),
    results: rows.slice(0, limit).map((r) => ({
      ...result(r, codes),
      ...(administrative ? { locality_match: "municipality" } : {}),
      ...(line !== address ? { ignored_floor: true } : {}),
      ...(staircase ? { ignored_staircase: q?.staircase } : {}),
      ...(retry ? { postal_code_match: false } : {}),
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
