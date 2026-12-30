// Only receive a position if the range lookup has a unique match.
import { readFileSync } from "node:fs";
import { score, summarize } from "./score.mjs";
const rows = JSON.parse(readFileSync(process.argv[2]));
const matched = rows.filter((r) => r.line);
function measure(mode) {
  const scores = rows.map((r) =>
    score(
      { municipality: r.m, region: "BE-WAL", latitude: r.y, longitude: r.x },
      r.line
        ? [
            {
              latitude: r[mode][0],
              longitude: r[mode][1],
              codes: { municipality_id: r.m, region_code: "BE-WAL" },
              match_level: "street",
              coordinates_level:
                mode === "line" && !r.fallback ? "interpolation" : "street",
            },
          ]
        : [],
    ),
  );
  return { scores, summary: summarize(scores) };
}
const a = measure("mid"),
  b = measure("line");
const pairs = a.scores
  .map((r, i) => [r.m, b.scores[i].m])
  .filter(([x]) => Number.isFinite(x));
if (pairs.length !== matched.length) throw Error("Missing comparison");
console.log(
  JSON.stringify(
    {
      mid: a.summary,
      line: b.summary,
      gained100: pairs.filter(([x, y]) => x > 100 && y <= 100).length,
      lost100: pairs.filter(([x, y]) => x <= 100 && y > 100).length,
      closer: pairs.filter(([x, y]) => x > y).length,
      farther: pairs.filter(([x, y]) => x < y).length,
    },
    null,
    2,
  ),
);
