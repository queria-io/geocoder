import type { Rows } from "./sdb.generated";
import { distanceM } from "../../../worker/src/nearby";
import inputs from "../scripts/streets.json";

const os = "Contains Ordnance Survey data © Crown copyright and database right 2026.";
const sources: Record<string, [string, string]> = {
  CAN: [
    "Canterbury City Council granted planning applications 2019",
    "Canterbury City Council. Contains public sector information licensed under the Open Government Licence v3.0.",
  ],
  ONM: [
    "OS Open Names via Camden",
    os + " London Borough of Camden. Open Government Licence v3.0.",
  ],
  ROS: [
    "OS Open Roads via Stirling and OS Locator",
    os +
      " Stirling Council. Contains Ordnance Survey data © Crown copyright and database right 2014.",
  ],
  SEG: [
    "OS Locator 2014 via OpenAddressesUK",
    "Contains Ordnance Survey data © Crown copyright and database right 2014.",
  ],
  LOC: [
    "OS Locator 2014 via OpenAddressesUK",
    "Contains Ordnance Survey data © Crown copyright and database right 2014.",
  ],
  BUS: [
    "NaPTAN",
    "Department for Transport. Contains public sector information licensed under the Open Government Licence.",
  ],
};

export function selectStreet(matches: Rows["streets"][], keys: string[], codes: boolean) {
  if (!matches.length) return;
  const ranked = matches.sort((a, b) => keys.indexOf(a.k) - keys.indexOf(b.k));
  const sites = ranked.filter((x) => x.k.startsWith("H:"));
  const qualified = ranked.filter((x) => x.k.startsWith("D:"));
  // Do not allow a synthetic centre to suppress or replace a direct observation.
  // Conflicting observations still abstain, even when an estimate is available.
  const direct = ranked.filter((x) => !x.reference.startsWith("SEG/"));
  const pool = sites.length ? sites : qualified.length ? qualified : direct.length ? direct : ranked;
  const row = pool[0];
  if (
    sites.length > 1 ||
    pool.some((x) => distanceM(x.latitude, x.longitude, row.latitude, row.longitude) > 500)
  )
    return;
  const [tag, part] = row.reference.split("/");
  const [dataset, attribution] = sources[tag];
  const file =
    tag === "LOC"
      ? "OS_Locator2014_2_OPEN_xa" + part + ".txt"
      : tag === "CAN"
        ? "kent.json"
        : tag === "ONM"
          ? "cam.json"
          : tag === "BUS"
            ? "stops.csv"
            : null;
  const digest = file ? (inputs as Record<string, string[]>)[file][1] : undefined;
  return {
    matched_address: row.k.slice(2).replaceAll("|", ", "),
    latitude: row.latitude,
    longitude: row.longitude,
    match_level: sites.length ? "house_number" : "street",
    coordinates_level: sites.length ? "site" : "street",
    ambiguity: sites.length
      ? "2019 application site centroid. Occupancy and entrance unknown."
      : "Street proxy only. No house number or entrance verified.",
    evidence: {
      CAN: "application_site_label",
      ROS: "road_link_midpoint",
      ONM: "named_road_point",
      LOC: "historical_street_centre",
      SEG: "connected_street_extents",
      BUS: "street_bus_stop",
    }[tag],
    source: { dataset, attribution, record: row.reference, archive_sha256: digest },
    ...(codes ? { codes: { postcode: null, admin_district_code: null } } : {}),
  };
}
