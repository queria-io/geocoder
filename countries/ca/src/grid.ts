import type { Lookup } from "./search";

export function gridKeys(
  street: string,
  number: string,
  expanded = true,
): { key: string; f: number }[] {
  // A mile road has a numbered axis. The civic prefix identifies the cross road.
  const label = expanded
    ? street.replace(/^.* rd (?=\d+ *[new]$)/, "rd ")
    : street;
  const road = label.match(
    /^(?:(?:mun |mile )?(?:rd )?)0*(\d{1,3})(?: rd)? *([new])(?: rd)?$/,
  );
  const quadrant =
    expanded && street.match(/^(?:rd )?(\d{1,3}) *(n[ew])(?: rd)?$/);
  if (quadrant) {
    const keys = gridKeys("rd " + quadrant[1] + "n", number, false);
    return keys.slice(
      quadrant[2] === "ne" ? 0 : 1,
      quadrant[2] === "ne" ? 1 : 2,
    );
  }
  if (!road || !/^\d{5,6}$/.test(number)) return [];
  const mile = Number(road[1]),
    cross = Math.floor(Number(number) / 1000),
    offset = Number(number) % 1000;
  if (offset > 160) return [];
  if (road[2] === "n")
    return [
      { key: "d|x|" + cross + "|" + mile, f: offset / 160 },
      { key: "d|x|" + (-cross - 1) + "|" + mile, f: 1 - offset / 160 },
    ];
  return [
    {
      key: "d|y|" + (road[2] === "e" ? mile : -mile) + "|" + cross,
      f: offset / 160,
    },
  ];
}

export async function gridLookup(
  read: Lookup,
  number: string,
  street: string,
  town: string,
  normalize: (s: string) => string,
  codes: boolean,
  expanded = true,
  routes = false,
) {
  let keys = gridKeys(street, number, expanded);
  if (routes && /^\d{4,6}$/.test(number) && Number(number) % 1000 <= 160) {
    const n = number.padStart(5, "0");
    const bearing = street.match(/^([ew]) rd (\d+ *n)$/);
    if (bearing) keys = gridKeys("rd " + bearing[2] + bearing[1], n);
    else if (!keys.length) keys = gridKeys(street, n);
    const route = street.match(/^(?:(?:pr|pth|hwy|nw) *)?(\d{1,3})(?: hwy)?$/);
    if (route && /pr|pth|hwy/.test(street)) {
      keys = [
        {
          key: "h|" + Number(route[1]) + "|" + Math.floor(Number(n) / 1000),
          f: (Number(n) % 1000) / 160,
        },
      ];
    }
  }
  if (!keys.length) return [];
  const hits = await read(
    "MB",
    keys.map((x) => x.key),
  );
  return hits.flatMap(({ key, data }) => {
    const [city, municipality, y, x, y1, x1, a, b] = data;
    if (normalize(city) !== town) return [];
    const fraction = keys.find((k) => k.key === key)!.f;
    const f = data[8] ? 1 - fraction : fraction;
    return [
      {
        matched_address: [number + " " + street, city, "MB"].join(", "),
        city,
        region: "MB",
        latitude: y + (y1 - y) * f,
        longitude: x + (x1 - x) * f,
        match_level: "address",
        coordinates_level: "survey_grid",
        evidence: {
          dataset: "OpenMB.OriginalSurveyLegalDescriptions",
          quarter_ids: [...a, ...b],
          municipality_dataset: "OpenMB.MunicipalBoundaries",
          municipality_id: municipality,
          grid_key: key,
          ...(key.startsWith("h|")
            ? { road_dataset: "nrn.roadseg", road_fids: data.slice(9) }
            : {}),
          reference: "estimated_road_access",
        },
        ...(codes ? { codes: { province: "MB" } } : {}),
      },
    ];
  });
}
