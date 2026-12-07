// Reverse-geocode Wikidata coordinates with a local copy of the boundary PMTiles.
import { readFileSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { PMTiles, type Source, type RangeResponse } from "pmtiles";
import { parseCsv } from "../csv";
import { resolveAreas, type TilePoint } from "../../src/lookup";

const [, , pm, csv, out] = process.argv;
const fh = await open(pm);
const source: Source = {
  getKey: () => pm,
  getBytes: async (offset: number, length: number): Promise<RangeResponse> => {
    const b = Buffer.alloc(length);
    await fh.read(b, 0, length, offset);
    return { data: b.buffer.slice(b.byteOffset, b.byteOffset + length) };
  },
};
const archive = new PMTiles(source);
const cache = new Map<string, ArrayBuffer | null>();
const readTile = async ({ z, x, y }: TilePoint) => {
  const k = `${z}/${x}/${y}`;
  if (!cache.has(k)) cache.set(k, (await archive.getZxy(z, x, y))?.data ?? null);
  return cache.get(k) ?? null;
};
const rows = parseCsv(readFileSync(csv, "utf8")).slice(1);
const res = [];
for (const [id, , lat, lng] of rows) {
  const a = await resolveAreas(Number(lng), Number(lat), readTile);
  res.push(JSON.stringify({ id, city: a.city_code, small: a.estat_small_area_code }));
}
writeFileSync(out, res.join("\n"));
console.log(rows.length, cache.size);
