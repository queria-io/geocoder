import { distanceM } from "../../../worker/src/nearby";
import { forward, norm, parse, result } from "./forward";
import type { Read } from "./store";

// Called after a complete number failed. Both written endpoints must identify
// one building each within the same postal area and municipality.
export async function endpoints(
  read: Read,
  address: string,
  codes: boolean,
  limit: number,
) {
  const q = parse(address);
  if (!q?.pc || q.pc === "00000" || !q.city) return;
  const [, street, house] = q.key.split(":");
  const m = house.match(/^([1-9]\d{0,4})-([1-9]\d{0,4})$/);
  if (!m || Number(m[1]) >= Number(m[2])) return;
  const rows = await read([1, 2].map((i) => "a:" + street + ":" + m[i]));
  const points = [1, 2].map((i) =>
    rows.filter(
      (r) =>
        r[2] === m[i] &&
        r[3] === q.pc &&
        [r[4], r[5]].some((label) => label && norm(label) === q.city),
    ),
  );
  if (points.some((p) => p.length !== 1)) return;
  const [a, b] = points.map((p) => p[0]);
  if (!a[6] || a[6] !== b[6]) return;
  const distance = distanceM(+a[7], +a[8], +b[7], +b[8]);
  // Avoid replacing a street estimate with two points farther apart than
  // the benchmark's 100 m neighborhood.
  if (distance > 100) return;
  return {
    address,
    ambiguous: true,
    candidate_count: 2,
    farthest_candidate_distance: distance,
    results: [a, b].slice(0, limit).map((row) => ({
      ...result(row, codes),
      match_level: "street",
      evidence: { method: "listed_range_endpoint", requested_range: house },
    })),
  };
}

// A Paavo area label can explain a trailing district after a comma.
// It is never a replacement for the postcode or postal locality.
export async function postalDetail(
  read: Read,
  supplement: Read,
  address: string,
  codes: boolean,
  limit: number,
) {
  const line = address
    .normalize()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/ (?:suomi|finland)$/i, "");
  const m = line.match(/^(.+?)[ ,]+(?:FI-|AX-)?(\d{5}) ([^,\d]+)$/i);
  if (!m || m[2] === "00000") return;
  const [, prefix, pc, city] = m;
  const checked = async (s: string) => {
    const cleaned = [s.trim(), pc, city].join(" ");
    const q = parse(cleaned);
    if (q?.pc !== pc || q.city !== norm(city)) return;
    const hit = await forward(read, cleaned, codes, limit, "unit");
    return hit.results.length ? hit : undefined;
  };
  const district = prefix.match(
    /^(.+?\d[a-z]?(?: [a-z])?), ([\p{L} ,:.-]+)$/iu,
  );
  if (district) {
    const labels = await supplement(["p:" + pc]);
    if (labels.length !== 1) return;
    const [fid, ...names] = labels[0];
    if (
      !names.some((label) =>
        [label, ...label.split(" - ")].some(
          (part) =>
            part.normalize().replace(/\s+/g, " ").toLowerCase() ===
            district[2].toLowerCase(),
        ),
      )
    )
      return;
    const hit = await checked(district[1]);
    if (!hit) return;
    return {
      ...hit,
      address,
      results: hit.results.map((r) => ({
        ...r,
        postal_area: {
          label: district[2],
          source_id: fid,
          dataset: "Statistics Finland, Paavo 2026",
          url: "https://avoindata.suomi.fi/data/fi/dataset/paavo-postinumeroaluetilastot",
          license: "https://creativecommons.org/licenses/by/4.0/",
          changes: "Selected area names and split compound labels",
        },
      })),
    };
  }
  const visit = prefix.match(
    /^.+?\d[^,]*, (?:käyntiosoite|besöksadress): (.+)$/i,
  );
  if (!visit) return;
  const hit = await checked(visit[1]);
  if (!hit) return;
  return {
    ...hit,
    address,
    results: hit.results.map((r) => ({ ...r, used_visiting_address: true })),
  };
}
