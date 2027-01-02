import type { Rows } from "./sdb.generated";
import manifest from "../scripts/planning.json";
import authorities from "../scripts/authorities.json";
import registers from "../scripts/registers.json";
import places from "./planning-places.generated";
import snapshot from "./snapshot.generated";
import { sources } from "./designations";

export function planningKey(address: string) {
  const key = address.normalize("NFKC").toUpperCase().trim().replace(/\s+/g, " ").replace(/\s*,\s*/g, ", ");
  const split = key.lastIndexOf(", ");
  return split > 0 && /^\d+[A-Z]? /.test(key) && places.has(key.slice(split + 2)) ? key : undefined;
}

export function planned(row: Rows["planning"], codes: boolean) {
  const [authority, district] = authorities[row.authority as keyof typeof authorities];
  const [url, sha] = manifest[row.file as keyof typeof manifest];
  const postcode = row.pc.slice(0, -3) + " " + row.pc.slice(-3);
  const direct = !!row.uprn;
  const tree = row.file.includes("-pr3-");
  return {
    matched_address: direct ? row.k : postcode,
    latitude: row.latitude,
    longitude: row.longitude,
    match_level: direct ? "house_number" : "postcode",
    coordinates_level: direct ? "property" : "postcode",
    evidence: row.ref ? "listed_feature_uprn" : tree ? "tree_register_uprn" : direct ? "planning_label_uprn" : "planning_label_postcode",
    ambiguity: row.ref ? "UPRN of a listed feature. Occupancy, subdivision and entrance unknown."
      : tree ? "Property associated with a tree record. Dwelling and entrance unverified." : direct ? "Planning record point. Units may share a location."
      : "Planning label only. Postcode representative, no property identified.",
    source: {
      dataset: authority + (row.ref ? " listed building outline" : tree ? " protected tree register" : " Article 4 direction area"),
      record: row.origin, part: Number(row.part), url, archive_sha256: sha,
      attribution: authority + (row.authority === "139" ? ", English Heritage" : row.authority === "288" ? ", HE, SDC" : "") + ". © Crown copyright and database right 2026. Contains public sector information licensed under the Open Government Licence v3.0.",
    },
    ...(row.ref ? {
      title_source: { ...sources.England, reference: row.ref },
      locality_source: {
        dataset: "ONS Built Up Areas December 2024 EW BGG V2",
        item: "8d5b9097972c41a2b3d84e2a10c9c8dc",
        attribution: "Contains OS data © Crown copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026.",
      },
    } : {}),
    ...(direct ? {
      coordinate_source: {
        dataset: "ONS UPRN Directory, September 2026",
        archive_sha256: registers["directory.zip"][1],
        attribution: "Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and Database right 2026. Contains GeoPlace data © Local Government Information House Limited copyright and database right 2026. Source: Office for National Statistics licensed under the Open Government Licence v.3.0",
      },
    } : {
      postcode_source: {
        dataset: snapshot.dataset, archive_sha256: snapshot.sha256, version: snapshot.version,
        member: row.member, record: Number(row.record), quality: row.pqi,
        attribution: "Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and Database right 2026. Contains National Statistics data © Crown copyright and database right 2026.",
      },
    }),
    ...(codes ? { codes: { postcode, admin_district_code: direct ? district : null, ...(direct ? { uprn: row.uprn } : {}) } } : {}),
  };
}
