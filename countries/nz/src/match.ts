import { distanceM } from "../../../worker/src/nearby";
export type Site = [
  number,
  string,
  string,
  string | null,
  string | null,
  string | null,
  number,
  number,
];
export type Read = (keys: string[]) => Promise<Site[]>;
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const types: Record<string, string> = {
  street: "st",
  road: "rd",
  avenue: "ave",
  drive: "dr",
  place: "pl",
  crescent: "cres",
  terrace: "tce",
  lane: "ln",
  highway: "hwy",
  parade: "pde",
  close: "cl",
  court: "ct",
  boulevard: "blvd",
};
function result(s: Site, codes: boolean, ambiguous: boolean) {
  const [id, num, road, suburb, city, area, latitude, longitude] = s;
  return {
    full_address: [num + " " + road, suburb, city].filter(Boolean).join(", "),
    latitude,
    longitude,
    area,
    match_level: "residence_number",
    coordinates_level: "address_point",
    ambiguous,
    source_id: id,
    ...(codes ? { codes: { address_id: id } } : {}),
  };
}
export async function forward(
  read: Read,
  text: string,
  limit: number,
  codes: boolean,
  complete = false,
) {
  const clean = text
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[,\s]+(?:new zealand|nz)$/, "")
    .replace(/[,\s]+\d{4}$/, "")
    .replace(/\s*([/–-])\s*/g, (_, x) => (x === "–" ? "-" : x))
    .replace(/^(?:unit|flat|apt|apartment)\s+([a-z0-9]+)[,\s]+(?=\d)/, "$1/")
    .replace(/\b(?:r\.?d\.?)\s*\d+[a-z]?\b/g, " ");
  const parsed = clean.match(/^((?:[a-z0-9]+\/)?\d+[a-z]?(?:-\d+[a-z]?)?)\s+(.+)$/);
  if (!parsed) return [];
  const [, number, body] = parsed,
    input = fold(body);
  if (!input) return [];
  const sites = await read(["n" + number + ":" + input.slice(0, 4)]);
  const scored = sites
    .map((s) => {
      const [, , road, suburb, city, area] = s;
      const names = [fold(road), fold(road.replace(/\w+$/, (w) => types[w.toLowerCase()] ?? w))];
      const local = fold(suburb ?? ""),
        town = fold(city ?? ""),
        ta = fold(area ?? "");
      const tails = [local + town, local, town, ta, local + ta, local + town + ta, ""];
      let score = 0;
      for (const name of names) {
        if (complete && tails.some((t) => (name + t).startsWith(input))) score = 1;
        if (!input.startsWith(name)) continue;
        const tail = input.slice(name.length);
        if (tails.includes(tail)) score = Math.max(score, tail ? 4 : 2);
      }
      return { s, score };
    })
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score || a.s[0] - b.s[0]);
  const ties = scored.filter((x) => x.score === scored[0].score);
  return ties.slice(0, limit).map((x) => result(x.s, codes, ties.length > 1));
}
export async function reverse(read: Read, lat: number, lon: number, limit: number, codes: boolean) {
  const keys: string[] = [];
  for (const i of [-1, 0, 1])
    for (const j of [-1, 0, 1])
      keys.push("g" + (Math.floor(lat / 0.003) + i) + ":" + (Math.floor(lon / 0.003) + j));
  const sites = (await read(keys))
    .map((s) => ({ s, d: distanceM(lat, lon, s[6], s[7]) }))
    .filter((x) => x.d <= 150)
    .sort((a, b) => a.d - b.d || a.s[0] - b.s[0]);
  return sites
    .slice(0, limit)
    .map(({ s, d }) => ({ ...result(s, codes, sites[1]?.d === sites[0]?.d), distance: d }));
}
