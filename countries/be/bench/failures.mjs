/** Save aggregate failure strata only. Never emit raw queries or coordinates. */
export function classify(row, response, score) {
  if (!response.results.length) {
    if (row.kind === "unit") return "unit_not_parsed_or_not_found";
    if (row.kind === "number_first")
      return "number_first_not_parsed_or_not_found";
    return "no_candidate";
  }
  if (score.wrong_region) return "region";
  if (!score.municipality) return "municipality";
  if (!score.house) return "street_only";
  if (score.m > 1000 && score.top5) return "ranking_over_1km";
  if (score.m > 1000) return "wrong_site_over_1km";
  if (score.m > 100) return "wrong_site_over_100m";
  if (score.m > 25) return "beyond_25m";
  return "within_25m";
}
