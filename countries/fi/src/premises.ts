import { forward, norm, parse, result } from "./forward";
import type { Read } from "./store";

// Keep an explicit list of premises qualifiers. Never drop arbitrary text
// after a comma, an alternate street, or the end of a house number range.
const qualifier =
  /^(?:(?:rak\.?|rakennus|ovi|talo|hus|dörr)\s+[a-z0-9]+|[a-z](?:-[a-z])?[- ](?:rappu|porras|talo|rakennus|ovi|trappa|hus)|[a-z]-[a-z]|(?:\d{1,2}\.?\s+ja\s+)?\d{1,2}\.?\s*(?:krs\.?|kerros|vån\.?|våning))$/i;

export async function premises(
  read: Read,
  supplement: Read,
  address: string,
  codes: boolean,
  limit: number,
) {
  const line = address
    .normalize()
    .trim()
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/ (suomi|finland)$/i, "");
  const postal = line.match(/^(.+?)[ ,]+(?:FI-|AX-)?(\d{5}) +([^\d,]+)$/i);
  if (!postal || postal[2] === "00000") return;
  const [, prefix, pc, city] = postal;
  const place = norm(city);
  if (!place) return;
  if (!/\d/.test(prefix)) {
    if (/^(?:pl|pb|pobox|postilokero|postbox)$/i.test(norm(prefix))) return;
    const rows = await supplement(["n:" + norm(prefix) + ":" + pc]);
    if (rows.length !== 1) return;
    const r = rows[0];
    // The index folds punctuation. Verify the actual label as well.
    const literal = (s: string) =>
      s
        .normalize()
        .trim()
        .replace(/[–—]/g, "-")
        .replace(/\s+/g, "")
        .replace(/,+$/, "")
        .toLowerCase();
    if (r[2] !== null || r[3] !== pc || literal(r[1]) !== literal(prefix))
      return;
    if (![r[4], r[5]].some((s) => s && norm(s) === place)) {
      const ids = await read(["m:" + place]);
      if (ids.length !== 1 || ids[0][0] !== r[6]) return;
    }
    return {
      address,
      ambiguous: false,
      candidate_count: 1,
      farthest_candidate_distance: 0,
      results: [
        {
          ...result(r, codes),
          match_level: "address_name",
          evidence: { method: "unique_unnumbered_name_in_postcode" },
        },
      ],
    };
  }
  const match = prefix.match(/^(.+? \d+[a-z]?(?:-\d+[a-z]?)?)(?:, *| +)(.+)$/i);
  if (!match) return;
  const [, numbered, extra] = match;
  const tags = extra.split(/, */).map((s) => s.replace(/^\((.+)\)$/, "$1"));
  const repeated = extra === pc + " " + city || extra === city;
  if (!repeated && !tags.every((tag) => qualifier.test(tag))) return;
  const cleaned = [numbered, pc, city].join(" ");
  const q = parse(cleaned);
  if (q?.pc !== pc || q.city !== place) return;
  const hit = await forward(read, cleaned, codes, limit);
  if (!hit.results.length) return;
  return {
    ...hit,
    address,
    results: hit.results.map((r) => ({
      ...r,
      ignored_qualifier: repeated ? "repeated_locality" : "premises",
    })),
  };
}
