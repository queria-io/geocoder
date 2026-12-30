import type { Rows } from "./sdb.generated";

import { outlines } from "../.cache/outlines";

const councils = {
  dbc: {
    dataset: "Dartford Borough Council listed building outlines",
    item: "3d87ee6650bb486281937828950ff9b8",
    attribution:
      "©Dartford Borough Council 2026. ©Ordnance Survey AC0000809511 ©Geoplace ©Historic England. Open Government Licence v3.0.",
  },
  cdc: {
    dataset: "Cotswold District Council listed buildings",
    item: "03d2b15ed5e94c79bf15f33a9ac5148d",
    attribution: "©Cotswold District Council. Open Government Licence v3.0.",
  },
  hdc: {
    dataset: "Horsham District Council listed buildings",
    item: "b68e0e1fd0b945f2b7eba2c8ef3acdc2",
    attribution:
      "Open Government Licence. Contains OS data © Crown copyright and database right, 2026.",
  },
};

export const sources = {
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
  const english = country === "England" && !register;
  const link = english ? outlines[row.reference] : undefined;
  const area = english && row.locality;
  return {
    matched_address:
      row.locality && country !== "Scotland" ? row.title + ", " + row.locality : row.title,
    latitude: row.latitude,
    longitude: row.longitude,
    match_level: /^[QN]:/.test(row.k) ? "premise" : "house_number",
    coordinates_level: register ? "property" : "building",
    ambiguity: multiple
      ? "Multiple records match this number and street"
      : register
        ? "Council property point from 2023. Current occupancy and entrance are unknown."
        : "Listed feature point. A designation can include multiple premises.",
    ...(area
      ? {
          locality_source: {
            dataset: "ONS Built Up Areas December 2024 EW BGG V2",
            item: "8d5b9097972c41a2b3d84e2a10c9c8dc",
            attribution:
              "Contains OS data © Crown copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026.",
          },
        }
      : {}),
    ...(codes && link
      ? { uprn_source: { ...councils[link.council], record: link.object_id } }
      : {}),
    evidence:
      area && !postal
        ? "number_street_built_up_area"
        : row.k.startsWith("N:")
          ? "register_name_locality"
          : row.k.startsWith("Q:")
            ? "register_components_locality"
            : postal
              ? "number_street_near_postcode"
              : "number_street_locality",
    source: register
      ? {
          dataset: "Copeland Borough Council LLPG Addresses",
          archive_sha256: "d5339c4eecc58cd2c895c0725c2e2d33f43b1aa36a918f340b7d29767d139050",
          attribution:
            "Contains public sector information licensed under the Open Government Licence v3.0. Copeland Borough Council.",
          version: "2023-04-13",
          record: row.reference,
        }
      : { ...sources[country], version: "2026-12-29", record: row.reference },
    postcode_source: postal?.source ?? null,
    ...(codes
      ? {
          codes: {
            ...(register ? { uprn: row.reference.slice(5) } : link ? { uprn: link.uprn } : {}),
            postcode: postal?.matched_address ?? null,
            admin_district_code: null,
          },
        }
      : {}),
  };
}
