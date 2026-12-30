import { readFileSync } from "node:fs";
export function comparison(system: string, panel: string) {
  const postal =
    system === "postal"
      ? JSON.parse(readFileSync(".cache/" + panel + "-postal.json", "utf8"))
      : null;
  let i = 0;
  return async (r: any, address: string) => {
    if (postal) {
      const x = postal[i++];
      return {
        results:
          x.latitude == null
            ? []
            : [
                {
                  latitude: x.latitude,
                  longitude: x.longitude,
                  coordinates_level: "postal_code",
                  codes: { state: x.state_code },
                },
              ],
      };
    }
    if (system !== "nominatim")
      throw Error("Only local comparators are supported");
    const q = new URLSearchParams({
      format: "jsonv2",
      addressdetails: "1",
      limit: "5",
      countrycodes: "de",
      q: address,
    });
    const port =
      panel === "mv-schools" || panel === "roofs-mv" || panel === "homes-mv"
        ? 18085
        : panel === "schools-ni"
          ? 18084
          : panel.startsWith("front-")
            ? 18083
            : process.env.CENTRAL
              ? 18082
              : 18081;
    const res = await fetch("http://127.0.0.1:" + port + "/search?" + q);
    if (!res.ok) throw Error("Local comparator failed " + res.status);
    const items = await res.json();
    return {
      results: items.map((x: any) => {
        const a = x.address;
        const site = a.house_number?.toLowerCase() === r.number.toLowerCase();
        return {
          latitude: +x.lat,
          longitude: +x.lon,
          match_level: site ? "house_number" : x.addresstype,
          coordinates_level: site ? "address" : x.addresstype,
          municipality: a.city ?? a.town ?? a.village ?? a.municipality,
          codes: { state: a["ISO3166-2-lvl4"]?.slice(3) },
        };
      }),
    };
  };
}
