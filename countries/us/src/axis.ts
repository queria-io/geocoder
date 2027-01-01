// East-west numbers grow westward. North-south numbers grow northward.
// Only a calibrated county supplies the two linear fits on a numbered side.
export type Axes = { W: number[]; N: number[] };
type Side = {
  kind: string;
  axes?: Axes;
  line: [number, number][];
  lat: number;
  lng: number;
  strategy?: string;
};

export function checkAxis(rows: {r: Side; score: number}[], house: string) {
  const match = /^(\d+)([NW])$/.exec(house);
  if (!match || !rows.length || !rows.every(({r}) => r.kind === "range" && r.axes)) return;
  const axis = match[2] as keyof Axes;
  const j = axis === "N" ? 1 : 0;
  const targets = rows.map(({r}) => {
    const [scale, origin] = r.axes![axis];
    return scale * Number(match[1]) + origin;
  });
  // Half the 1 km error budget leaves room for displacement across the road.
  const fits = rows.map(({r}, i) =>
    Math.abs((j ? r.lat : r.lng) - targets[i]) * 111195 *
      (j ? 1 : Math.cos(r.lat * Math.PI / 180)) <= 500);
  if (fits.some(Boolean)) {
    rows.forEach((row,i) => {
      if (!fits[i]) row.score = -Infinity;
    });
    return;
  }
  // Retain the side and range. Move only to an unambiguous crossing.
  rows.forEach(({r},i) => {
    let hit: number[] | undefined;
    for (let k = 1; k < r.line.length; k++) {
      const a = r.line[k-1], b = r.line[k];
      if ((a[j] - targets[i]) * (b[j] - targets[i]) >= 0) continue;
      if (hit) return;
      const t = (targets[i] - a[j]) / (b[j] - a[j]);
      hit = [a[0] + t*(b[0]-a[0]), a[1] + t*(b[1]-a[1])];
    }
    if (hit) {
      [r.lng, r.lat] = hit;
      r.strategy = "grid_axis_intersection";
    }
  });
}
