import type { Rows } from "./sdb.generated";
import inputs from "../scripts/estates.json";
import parishes from "./estate-parishes.generated";
import snapshot from "./snapshot.generated";

export function completionKey(label: string, pc?: string) {
  if (pc && !/^(IP|NR)/.test(pc)) return null;
  const key = label.normalize("NFKC").toUpperCase().replace(/[’'.]/g, "")
    .replace(/[,\s]+/g, " ").trim();
  if (!/^\d+[A-Z]? [A-Z][A-Z -]+$/.test(key)) return null;
  return parishes.some(p => (key + " ").includes(" " + p + " ")) ? key : null;
}

export function estate(row: Rows["estates"], codes: boolean) {
  const completion = row.file === "east-0.json";
  const site = row.file !== "assets.xlsx";
  const postcode = row.pc.slice(0, -3) + " " + row.pc.slice(-3);
  const name = completion ? "East Suffolk Council" : site ? "Bristol City Council" : "Nottingham City Council";
  return {
    matched_address: site ? row.label : postcode,
    latitude: row.latitude,
    longitude: row.longitude,
    match_level: site ? (row.label.startsWith("FLAT ") ? "premise" : "house_number") : "postcode",
    coordinates_level: site ? "site" : "postcode",
    evidence: completion ? "single_home_completion_site" : site ? "ownership_parcel_centroid" : "asset_label_postcode",
    ambiguity: completion ? "Single-home development site. No dwelling entrance or UPRN verified." : site
      ? "Council parcel centroid. Multiple dwellings may share a site. No entrance or UPRN verified."
      : "Asset label resolves a postal unit only. No dwelling position verified.",
    source: {
      dataset: name + (completion ? " Housing Completions Net Additional Dwellings" : site ? " property ownership" : " asset register 2026"),
      archive_sha256: inputs[row.file as keyof typeof inputs][1],
      record: Number(row.origin),
      attribution: completion ? "© East Suffolk Council, 2026. This Housing Completions Net Additional Dwellings dataset is licensed under the Open Government Licence 3.0." : name + ". Contains public sector information licensed under the Open Government Licence. Contains OS data © Crown copyright and database right 2026.",
    },
    ...(completion ? {} : site ? { parcel_radius_m: Number(row.radius) } : {
      postcode_source: {
        dataset: snapshot.dataset, archive_sha256: snapshot.sha256, version: snapshot.version,
        member: row.member, record: Number(row.record), quality: row.pqi,
        attribution: "Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and Database right 2026. Contains National Statistics data © Crown copyright and database right 2026.",
      },
    }),
    ...(codes ? { codes: { postcode, admin_district_code: null } } : {}),
  };
}
