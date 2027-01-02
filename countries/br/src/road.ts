import { distanceM } from "../../../worker/src/nearby";
type Vertex = [number, number];
const types: Record<string, string> = {
  RUA: "R",
  AVENIDA: "AV",
  TRAVESSA: "TRAV",
  ESTRADA: "ESTR",
  PRACA: "PCA",
  BECO: "BC",
  ALAMEDA: "AL",
  LARGO: "LG",
};
export function parseRoad(name: string) {
  const m = name.match(
    /^(.+?) (?:N |NUMERO )?(\d{1,5})(?: (?:APTO|AP|BLOCO) [A-Z0-9]+)* PORTO ALEGRE(?: RS)?$/,
  );
  if (!m || Number(m[2]) === 0) return;
  const street = m[1].replace(/^[A-Z]+/, (x) => types[x] ?? x);
  return { key: "r:" + street + ":" + Math.floor(Number(m[2]) / 1000), number: Number(m[2]) };
}
export function along(line: Vertex[], fraction: number) {
  const lengths = line.slice(1).map(([x, y], i) => distanceM(line[i][1], line[i][0], y, x));
  let remaining = lengths.reduce((a, b) => a + b, 0) * fraction;
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i];
    if (!length) continue;
    if (remaining <= length) {
      const [x, y] = line[i],
        t = remaining / length;
      return { longitude: x + t * (line[i + 1][0] - x), latitude: y + t * (line[i + 1][1] - y) };
    }
    remaining -= length;
  }
  return null;
}
export function interpolate(v: string, n: number, codes: boolean) {
  const [id, street, a, b, c, d, line] = JSON.parse(v);
  const [lo, hi] = n % 2 ? [a, b] : [c, d];
  if (
    !(lo > 0 && hi > 0) ||
    lo % 2 !== n % 2 ||
    hi % 2 !== n % 2 ||
    n < Math.min(lo, hi) ||
    n > Math.max(lo, hi)
  )
    return [];
  const point = along(line, hi === lo ? 0.5 : (n - lo) / (hi - lo));
  if (!point) return [];
  return [
    {
      ...point,
      formatted_address: street + ", " + n + ", Porto Alegre - RS",
      match_level: "house_number",
      coordinates_level: "interpolation",
      source_record: "EixosLogradouros:OBJECTID:" + id,
      range: [lo, hi],
      ...(codes ? { codes: { state: "RS", municipality_code: "4314902" } } : {}),
    },
  ];
}
