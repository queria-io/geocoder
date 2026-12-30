import { readFileSync, writeFileSync } from "node:fs";
import { forward, reader, parse, norm, type Read } from "../src/match";
const panel = process.argv[2] ?? "dev";
const pilot = process.env.REGIONS?.split(",");
const root = pilot || panel === "omitted" ? "pilot" : "index";
const localHole = panel === "locality-hole";
const blind = panel === "locality-blind";
if (blind || localHole)
  writeFileSync(
    ".cache/" + panel + ".json",
    readFileSync(".cache/locality.json"),
  );
const sectionsOnly = panel === "sections";
if (sectionsOnly) {
  const dev = JSON.parse(readFileSync(".cache/dev.json", "utf8"));
  writeFileSync(
    ".cache/sections.json",
    JSON.stringify(dev.filter((x: any) => x.form === "canonical")),
  );
}
const files = new Map<string, Buffer>();
const lookup = reader({
  async get(path, opt) {
    let file = files.get(path);
    if (!file) {
      file = readFileSync(
        ".cache/" + (path.startsWith("ine/") ? "index" : root) + "/" + path,
      );
      files.set(path, file);
    }
    const r = opt?.range;
    const data = r ? file.subarray(r.offset, r.offset + r.length) : file;
    return {
      async arrayBuffer() {
        return Uint8Array.from(data).buffer;
      },
    };
  },
});
// Treat every address-point lookup as empty in the national section-only panel.
const read: Read = (keys) =>
  sectionsOnly && !keys[0]?.startsWith("i:")
    ? Promise.resolve([])
    : lookup(blind ? keys.filter((k) => k.includes("::@")) : keys);
// Hide every occurrence of the requested number in every candidate street.
const gaps = localHole || panel === "gaps" || panel === "locality-gaps";
if (gaps && pilot) throw Error("Use the national index for gaps");
if (panel === "gaps") {
  const dev = JSON.parse(readFileSync(".cache/dev.json", "utf8"));
  writeFileSync(
    ".cache/gaps.json",
    JSON.stringify(
      dev.filter(
        (x: any) =>
          x.form === "canonical" &&
          /^[1-9][0-9]*$/.test(parse(x.address)?.num ?? ""),
      ),
    ),
  );
}
const inputs = JSON.parse(
  readFileSync(".cache/" + panel + ".json", "utf8"),
).filter((x: any) => !pilot || pilot.includes(x.ine_mun.slice(0, 2)));
const rows = [];
const warnings = [];
for (const { address, id, mask_number } of inputs) {
  const num = gaps ? (mask_number ?? parse(address)!.num) : "";
  const place = localHole ? parse(address)?.locality : undefined;
  const masked: Read = async (keys) =>
    (await read(keys)).flatMap((row) => {
      if (row.k.includes("::@")) return [row];
      if (!row.k.startsWith("s:") && !row.k.startsWith("l:")) return [row];
      const street = row.value.slice();
      // In the local-hole panel only, retain numbers in sibling settlements.
      const sibling =
        localHole && place && street[6] && norm(street[6]) !== place;
      street[5] = street[5].filter(
        (point: string[]) =>
          point[4] !== id.split("/")[0] &&
          (sibling || Number(point[0]) !== Number(num)),
      );
      return street[5].length ? [{ ...row, value: street }] : [];
    });
  const { results, ambiguous } = await forward(
    gaps ? masked : read,
    address,
    true,
    5,
  );
  if (gaps || blind)
    for (const r of results) {
      if (
        "extent_ids" in r.source &&
        r.source.extent_ids.includes(id.split("/")[0])
      )
        throw Error("Masked portal contributed to an extent");
    }
  warnings.push(ambiguous);
  rows.push({ id, results });
}
console.log(
  panel,
  rows.length,
  rows.filter((x) => x.results.length).length,
  rows.filter((x) => x.results[0]?.match_level === "number").length,
);
if (!pilot)
  writeFileSync(".cache/" + panel + "-output.json", JSON.stringify(rows));

if (!pilot)
  writeFileSync(
    ".cache/" + panel + "-ambiguous.json",
    JSON.stringify(warnings),
  );
