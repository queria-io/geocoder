import type { Rows } from "./sdb.generated";

const sources = {
  England: {
    dataset: "Historic England listed buildings",
    archive_sha256: "79bad57ddc68f07d637c9ead00809a9e111d6d91115062e37e5d5f337559db60",
    attribution:
      "© Historic England 2026. Contains Ordnance Survey data © Crown copyright and database right 2026. The Historic England GIS Data contained in this material was obtained on 2026-12-29. The most publicly available up to date Historic England GIS Data can be obtained from HistoricEngland.org.uk.",
  },
  Scotland: {
    dataset: "Historic Environment Scotland listed buildings",
    archive_sha256: "87301f27be413f32abbb987352def0b43cecb780f9b153aa2c531d9f2f9b3ca8",
    attribution:
      "Contains Historic Environment Scotland and Ordnance Survey data © Historic Environment Scotland - Scottish Charity No. SC045925 © Crown copyright and database right 2026",
  },
  "Northern Ireland": {
    dataset: "Department for Communities Historic Buildings Record",
    archive_sha256: "6959a07ffc68fc2a59d2c084728db2d5f9c95985f07fdecc7e68b521115a8896",
    attribution:
      "Contains public sector information licensed under the Open Government Licence v2.0. Department for Communities, Northern Ireland via OpenDataNI.",
  },
  Wales: {
    dataset: "Cadw listed buildings",
    archive_sha256: "ce6f2e62026d672087a87f5a67a654d2019542616a2aac43407804224529f75e",
    attribution:
      "Designated Historic Asset GIS Data, The Welsh Historic Environment Service (Cadw), 2026-12-29, licensed under the Open Government Licence https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
  },
};

export function building(
  row: Rows["premises"],
  codes: boolean,
  postal:
    | {
        source: { dataset: string };
        matched_address: string;
      }
    | undefined,
  multiple: boolean,
) {
  const country = row.country;
  const register = row.reference.startsWith("LLPG/");
  if (
    country !== "England" &&
    country !== "Wales" &&
    country !== "Northern Ireland" &&
    country !== "Scotland"
  )
    throw Error("Unknown designation source");
  return {
    matched_address:
      row.locality && country !== "Scotland" ? row.title + ", " + row.locality : row.title,
    latitude: row.latitude,
    longitude: row.longitude,
    match_level: "house_number",
    coordinates_level: register ? "property" : "building",
    ambiguity: multiple
      ? "Multiple records match this number and street"
      : register
        ? "Council property point from 2023. Current occupancy and entrance are unknown."
        : "Listed feature point. A designation can include multiple premises.",
    evidence: postal ? "number_street_near_postcode" : "number_street_locality",
    source: register
      ? {
          dataset: "Copeland Borough Council LLPG Addresses",
          archive_sha256: "21a243338a50b71e8aa1ed2f940be99faf8815ec0d82bced71804ad54a41e2d8",
          attribution: "Contains public sector information licensed under the Open Government Licence v3.0. Copeland Borough Council.",
          version: "2023-04-13",
          record: row.reference,
        }
      : { ...sources[country], version: "2026-12-29", record: row.reference },
    postcode_source: postal?.source ?? null,
    ...(codes
      ? { codes: { postcode: postal?.matched_address ?? null, admin_district_code: null } }
      : {}),
  };
}
