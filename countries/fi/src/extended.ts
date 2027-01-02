import { forward, norm, parse, stripFloor } from "./forward";
import type { Read } from "./store";

// Called only after the strict, directory and unit lookups all miss.
export async function recover(
  read: Read,
  address: string,
  codes: boolean,
  limit: number,
) {
  const line = stripFloor(address);
  const q = parse(line);
  if (!q?.pc || q.pc === "00000" || !q.city) return;
  // Some service addresses label a district followed by its municipality.
  // Require a recognized municipality and keep the original postcode.
  const parts = line.match(
    /^(.+?[ ,]+(?:(?:FI|AX)-)?(\d{5}))[ ,]+[^()]+\(([^()]+)\)\s*$/i,
  );
  if (parts) {
    if (parts[2] !== q.pc) return;
    const municipality = norm(parts[3]);
    const ids = await read(["m:" + municipality]);
    if (ids.length !== 1) return;
    const id = ids[0][0];
    const scoped: Read = async (keys) =>
      keys[0].startsWith("m:")
        ? ids
        : (await read(keys)).filter((r) => r[6] === id);
    const match = await forward(
      scoped,
      parts[1] + " " + parts[3],
      codes,
      limit,
      "unit",
    );
    if (!match.results.length) return;
    return {
      ...match,
      address,
      results: match.results.map((r) => ({
        ...r,
        locality_match: "parenthesized_municipality",
        ...(line !== address ? { ignored_floor: true } : {}),
      })),
    };
  }
  const town = await forward(read, line, codes, limit, "locality");
  const response = town.results.length
    ? town
    : await forward(read, line, codes, limit, true);
  if (!response.results.length) return;
  return {
    ...response,
    address,
    results: response.results.map((r) => ({
      ...r,
      ...(line !== address ? { ignored_floor: true } : {}),
    })),
  };
}
