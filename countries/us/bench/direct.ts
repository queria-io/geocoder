// Run the same forward resolver against local SDB files without HTTP overhead.
import { profileFamilies } from "./families";
import { roadBands } from "./bands.mjs";
import {
  readFileSync,
  openSync,
  readSync,
  existsSync,
  readdirSync,
  closeSync,
  writeFileSync,
} from "node:fs";
import { store, type Bucket } from "../src/store";
import { openAreas, locate } from "../src/geography";
import { forward } from "../src/forward";
import { distanceM } from "../../../worker/src/nearby";
const root = "public/sdb/";
const bands = roadBands(root);
const roadsOnly = process.env.ROADS_ONLY === "1";
const roadLexicon = roadsOnly && process.env.ROAD_LEXICON === "1";
if (roadLexicon && !existsSync("public/withheld/LX/data/manifest.json"))
  throw Error("Build the road vocabulary first");
const bucket: Bucket = {
  async get(path, options) {
    const file = bands && path.startsWith(bands.region + "/")
      ? bands.base + "/" + path
      : roadLexicon && path.startsWith("LX/")
        ? "public/withheld/" + path
        : process.env.RURAL_REGION && path.startsWith(process.env.RURAL_REGION + "/")
          ? (process.env.RURAL_ROOT ?? "public/rural") + "/" + path
          : process.env.CATALOG && path.startsWith("US/")
            ? process.env.CATALOG + "/" + path
            : root + path;
    if (!existsSync(file)) return null;
    return {
      async arrayBuffer() {
        if (!options) return new Uint8Array(readFileSync(file)).buffer;
        const { offset, length } = options.range;
        const bytes = new Uint8Array(length);
        const fd = openSync(file, "r");
        try {
          if (readSync(fd, bytes, 0, length, offset) !== length) throw Error("Short read");
        } finally {
          closeSync(fd);
        }
        return bytes.buffer;
      },
    };
  },
};
const [version, split, ...panels] = process.argv.slice(2);
const db = await openAreas(bucket);
for (const panel of panels) {
  const regions = readdirSync(root).filter((r) => existsSync(root + r + "/data/manifest.json"));
  if (bands && !regions.includes(bands.region)) regions.push(bands.region);
  const profile = process.env.PROFILE_KEYS === "1" ? profileFamilies(bucket) : undefined;
  const raw = store(
    profile?.bucket ?? bucket,
    regions
      .filter((r) => r !== "R" + process.env.RURAL_REGION &&
        (!/^B[A-Z]{2}$/.test(r) || bands?.region === r))
      .join(","),
  );
  const lookup = profile ? profile.wrap(raw) : raw;
  const withhold = ["apt", "borough"].includes(panel) || roadsOnly;
  const read: typeof lookup = withhold
    ? (region, keys) =>
        roadsOnly && region === "LX" && !roadLexicon
          ? Promise.resolve([])
          : lookup(
              region,
              keys.filter((k) => !k.startsWith("P:") && !k.startsWith("H:")),
            )
    : lookup;
  const out = [];
  const rows = JSON.parse(readFileSync(".cache/" + panel + "-" + split + ".json", "utf8"));
  for (const row of rows) {
    const res = await forward(
      read,
      row.address,
      true,
      20,
      (x, y) => locate(db, x, y),
      process.env.ALLOW_AREA === "1",
      process.env.DEFER_ROAD_JSON === "1",
    );
    if (withhold && res.results.some((r) => ["address", "parcel"].includes(r.coordinates_level)))
      throw Error("Point leakage");
    if (profile) continue;
    const hits = res.results.map((r) => ({
      lat: r.latitude,
      lng: r.longitude,
      error: distanceM(row.lat, row.lng, r.latitude, r.longitude),
      id: r.evidence.id,
      strategy: r.evidence.strategy,
      level: r.coordinates_level,
      number: r.match_level === "house_number",
    }));
    out.push({
      id: row.id,
      pattern: row.pattern,
      hits,
      ambiguous: res.ambiguous,
    });
  }
  if (profile) {
    console.log(JSON.stringify({ panel, families: profile.summary() }));
    continue;
  }
  writeFileSync(".cache/" + panel + "-" + split + "-" + version, JSON.stringify(out));
  const errs = out.flatMap((r) => r.hits.slice(0, 1).map((h) => h.error)).sort((a, b) => a - b);
  console.log(
    panel,
    rows.length,
    errs.length,
    errs.filter((x) => x <= 100).length,
    errs.filter((x) => x > 1000).length,
    Math.round(errs[Math.floor((errs.length - 1) / 2)]),
    out.filter((r) => r.ambiguous).length,
  );
}
