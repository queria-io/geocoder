import type { Rows } from "./sdb.generated";
import manifest from "../scripts/registers.json";
import places from "./register-places.generated";
import snapshot from "./snapshot.generated";

const councils = {
  EHT: ["East Herts Council", "east.pdf"],
  MDV: ["Mid Devon District Council, January 2026", "md.xlsx"],
  EPS: ["Epsom and Ewell Borough Council", "council-ep.html"],
  CAM: ["London Borough of Camden", "council-cm.json"],
  LEI: ["Leicester City Council", "council-lc.csv"],
} as const;
const year = snapshot.version.slice(0, 4);
const licence = "Contains public sector information licensed under the Open Government Licence v3.0.";

export function registerKey(address: string) {
  const key = address.normalize("NFKC").toUpperCase().trim().replace(/\s+/g, " ").replace(/\s*,\s*/g, ", ");
  // Keep the full unit, building and range. The city alone never selects a record.
  const split = key.lastIndexOf(", ");
  return split > 0 && places.has(key.slice(split + 2)) ? key : undefined;
}

export function registered(row: Rows["registers"], codes: boolean) {
  const [name, file] = councils[row.council as keyof typeof councils];
  const property = row.council === "EPS" && !!row.uprn;
  const postcode = row.pc.slice(0, -3) + " " + row.pc.slice(-3);
  const source = {
    dataset: name + " licensing register",
    record: Number(row.origin),
    archive_sha256: manifest[file][1],
    attribution: name + ". " + licence,
  };
  return {
    matched_address: property ? row.k : postcode,
    latitude: row.latitude,
    longitude: row.longitude,
    match_level: property ? (/^\d+[A-Z]? [A-Z]/.test(row.k) ? "house_number" : "premise") : "postcode",
    coordinates_level: property ? "property" : "postcode",
    evidence: property ? "register_label_uprn" : "register_label_postcode",
    ambiguity: property
      ? "UPRN point. Other units may share this location. Entrance unknown."
      : "Exact register label, postcode representative only. No individual property identified.",
    source,
    ...(property ? {
      coordinate_source: {
        dataset: "ONS UPRN Directory, September 2026",
        archive_sha256: manifest["directory.zip"][1],
        member: "Data/ONSUD_E128_SEP_2026_SE.csv",
        record: Number(row.directory),
        attribution: "Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and Database right 2026. Contains GeoPlace data © Local Government Information House Limited copyright and database right 2026. Source: Office for National Statistics licensed under the Open Government Licence v.3.0",
      },
    } : {
      postcode_source: {
        dataset: snapshot.dataset,
        archive_sha256: snapshot.sha256,
        version: snapshot.version,
        member: row.member,
        record: Number(row.record),
        quality: row.pqi,
        attribution: "Contains OS data © Crown copyright and database right " + year +
          ". Contains Royal Mail data © Royal Mail copyright and Database right " + year +
          ". Contains National Statistics data © Crown copyright and database right " + year,
      },
    }),
    ...(codes ? { codes: { postcode, admin_district_code: null, ...(property ? { uprn: row.uprn } : {}) } } : {}),
  };
}
