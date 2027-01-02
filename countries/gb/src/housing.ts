import type { Rows } from "./sdb.generated";
import manifest from "../scripts/housing.json";
import registers from "../scripts/registers.json";
import { components, homes, ranges } from "./housing-places.generated";
import { homeLabels } from "./house.mjs";

export function homeKeys(label: string, pc?: string) {
  if (!label || (pc && !/^(IV|PH|KW|PA|FK|G[0-9]|KA|ML|HS|AB|DD|ZE|TD|KY|EH|DG)/.test(pc))) return [];
  const keys = homeLabels(label);
  return pc || homes.has(keys[0].split(" ").at(-1)!) ? keys : [];
}

export function rangeKey(query: { k: string; place: string } | null) {
  if (!query || !/^\d+ /.test(query.k) || !ranges.has(query.place)) return;
  return query.k + ", " + query.place;
}

export function completedHome(row: Rows["homes"], codes: boolean) {
  const national = row.file === "scot-lets.csv";
  const letting = row.file === "stirling.json";
  const postcode = row.pc.slice(0, -3) + " " + row.pc.slice(-3);
  return {
    matched_address: row.k,
    latitude: row.latitude,
    longitude: row.longitude,
    match_level: /^\d+[A-Z]? /.test(row.k) ? "house_number" : "premise",
    coordinates_level: "property",
    evidence: national ? "scottish_let_application_uprn" : letting ? "short_let_register_uprn" : "housing_completion_uprn",
    ambiguity: "Published property point. Units can share coordinates. Entrance unknown.",
    source: {
      dataset: national ? "Scottish Government short-term let applications, December 2025" : letting ? "Stirling Council short-term lets register" : "Highland Council house completions",
      record: Number(row.origin),
      archive_sha256: manifest[row.file as keyof typeof manifest][1],
      attribution: national
        ? "Scottish Government. Contains public sector information licensed under the Open Government Licence v3.0. © Crown copyright 2026. Contains Ordnance Survey data © Crown copyright and database right 2014."
        : letting
        ? "Stirling Council. Contains public sector information licensed under the Open Government Licence v3.0. Contains Ordnance Survey data © Crown copyright and database right 2026."
        : "Contains Highland Council information licensed under the Open Government Licence 3.0.",
    },
    coordinate_source: {
      dataset: "ONS UPRN Directory, September 2026",
      member: "Data/ONSUD_E128_SEP_2026_SC.csv",
      archive_sha256: registers["directory.zip"][1],
      attribution: "Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and Database right 2026. Contains GeoPlace data © Local Government Information House Limited copyright and database right 2026. Source: Office for National Statistics licensed under the Open Government Licence v.3.0",
    },
    ...(codes ? { codes: { uprn: row.uprn, postcode, admin_district_code: row.district } } : {}),
  };
}

export function estimated(row: Rows["ranges"], codes: boolean) {
  return {
    matched_address: row.k.replace(/^\d+ /, ""),
    latitude: row.latitude,
    longitude: row.longitude,
    match_level: "street",
    coordinates_level: "interpolated",
    evidence: "same_parity_road_interpolation",
    ambiguity: "Estimated between two same-side properties. The requested number may not exist.",
    source: {
      dataset: "OS Open Roads and Copeland Borough Council LLPG 2023",
      record: Number(row.origin),
      archive_sha256: manifest[row.file as keyof typeof manifest][1],
      anchors: ["LLPG/" + row.lower_id, "LLPG/" + row.upper_id],
      attribution: "Contains Ordnance Survey data © Crown copyright and database right 2026. Copeland Borough Council. Contains public sector information licensed under the Open Government Licence v3.0.",
    },
    ...(codes ? { codes: { postcode: null, admin_district_code: null } } : {}),
  };
}

export function componentKey(label: string) {
  const parts = label.normalize("NFKC").toUpperCase().replace(/[’'.]/g, "")
    .trim().replace(/\s+/g, " ").split(/\s*,\s*/);
  // Match the entire label, including every unit and locality token.
  // The place suffix only gates reads. It never selects a property on its own.
  if (parts.length === 1) {
    const full = parts[0];
    if (!/^[\p{L}\d &/-]+$/u.test(full) || /\b(?:PO BOX|BFPO|FREEPOST)\b/.test(full)) return;
    for (const place of components) {
      if (full.endsWith(" " + place)) return "U:" + full;
    }
    return;
  }
  const place = parts.pop();
  if (!place || !components.has(place) || parts.length !== 1 ||
      !/^[\p{L}\d &/-]+$/u.test(parts[0]) || /\b(?:PO BOX|BFPO|FREEPOST)\b/.test(parts[0])) return;
  return parts[0] + "|" + place;
}
