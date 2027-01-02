// Only the value column changes. Old snapshots and other row kinds use objects.
export function payload(value: string) {
  const row = JSON.parse(value);
  if (!Array.isArray(row)) return row;
  if (row[0] === "P1" && row.length === 16) {
    const [, id, house, street, zip, city, postal, urb, county, lat, lng, provider,
      placement, areaCity, pointLevel, pointSource] = row;
    return { kind: "address", id, house, street, zip, city, postal, urb, county,
      lat, lng, provider, placement, areaCity, pointLevel, pointSource };
  }
  if (row[0] === "R1" && row.length === 11) {
    const [, id, street, zip, a, b, parity, line, geoid, bounds, roofs] = row;
    return { kind: "range", id, street, zip, a, b, parity, line, geoid, bounds, roofs };
  }
  throw Error("Unsupported US index payload");
}
