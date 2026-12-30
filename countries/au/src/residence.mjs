import {parse} from "./match.mjs";

// The supplement is compiled locally for a pinned national release. Never
// move an alias, access point, inferred address, unit or ambiguous hit.
export function residentialPoint(response, supplement) {
  if (!supplement || response.ambiguous || response.unmatched_prefix ||
      response.results.length!==1) return response;
  const hit=response.results[0],e=hit.evidence;
  if (hit.match_level!=="number" || hit.coordinates_level!=="property" ||
      hit.method!=="point" || e.geocode_type_code!=="PC" || e.alias!==false ||
      e.manifest_sha256!==supplement.manifest || e.street_initial_expansion) return response;
  const row=supplement.records[e.address_detail_pid];
  if (!row || row.label!==hit.address || row.original[0]!==hit.latitude ||
      row.original[1]!==hit.longitude || !Number.isFinite(row.area_m2) || row.area_m2<10000 ||
      !Number.isFinite(row.shift_m) || row.shift_m<50) return response;
  const p=parse(response.address),target=parse(hit.address);
  if (p?.state!=="TAS" || !p.postcode || p.unit || p.key!==target?.key ||
      target.state!=="TAS" || p.postcode!==target.postcode) return response;
  const [latitude,longitude]=row.point;
  if (!(latitude>=-44 && latitude<=-39 && longitude>=143 && longitude<=149)) return response;
  return {...response,results:[{...hit,latitude,longitude,coordinates_level:"building",
    evidence:{...e,residential_centroid:{source:"Building Footprints, Cadastral Parcels and Address Geocodes from theLIST © State of Tasmania (Land Tasmania)",
      licence:"https://creativecommons.org/licenses/by/3.0/au/",receipt_sha256:supplement.receipt,
      building_id:row.building,parcel_id:row.parcel,area_m2:row.area_m2,shift_m:row.shift_m,
      original_latitude:hit.latitude,original_longitude:hit.longitude}}}]};
}
