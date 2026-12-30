export type Point = { a: string; h: string; y: number; x: number };

// Look only at immediate odd or even neighbors in a single street group.
// The midpoint should be at most 100 m from either known site.
export function bracket(points: Point[], house: string) {
  if (!/^[1-9]\d{0,5}$/.test(house)) return;
  const n = Number(house);
  const lower = points.find((p) => p.h === String(n - 2));
  const upper = points.find((p) => p.h === String(n + 2));
  if (!lower || !upper) return;
  const y = (lower.y + upper.y) / 2;
  const span =
    Math.hypot(
      lower.y - upper.y,
      (lower.x - upper.x) * Math.cos(((y / 1e5) * Math.PI) / 180),
    ) * 1.11195;
  if (span > 200 || span === 0) return;
  return {
    latitude: y / 1e5,
    longitude: (lower.x + upper.x) / 2e5,
    anchor_address_ids: [lower.a, upper.a],
  };
}

// When the number is missing, prefer the closest same-parity neighbor
// as street evidence. Do not extrapolate a new position from one point.
export function neighbor(points: Point[], house: string) {
  // A letter extension remains distinct from the principal civic number.
  const letter = /^([1-9]\d{0,5}) ?[a-z]$/i.exec(house);
  if (letter) {
    house = letter[1];
    let sibling: Point | undefined;
    let bestGap = Infinity;
    const target = letter[0].toLowerCase().slice(-1).charCodeAt(0);
    for (const point of points) {
      if (point.h === house) return point;
      if (!point.h.startsWith(house)) continue;
      const suffix = point.h.slice(house.length);
      if (!/^ ?[a-z]$/i.test(suffix)) continue;
      const delta = Math.abs(
        suffix.toLowerCase().slice(-1).charCodeAt(0) - target,
      );
      if (delta < bestGap) {
        sibling = point;
        bestGap = delta;
      }
    }
    if (sibling) return sibling;
  }
  if (!/^[1-9]\d{0,5}$/.test(house)) return;
  const n = Number(house);
  const adjacent =
    points.find((p) => p.h === String(n - 2)) ??
    points.find((p) => p.h === String(n + 2));

  if (adjacent) return adjacent;

  // A gap in the sequence leaves no immediate same-side evidence.
  // Use the closest plain number as a street reference, never as an exact hit.
  let best: Point | undefined;
  let gap = Infinity;
  for (const point of points) {
    if (!/^[1-9]\d{0,5}$/.test(point.h)) continue;
    const number = Number(point.h);
    const delta = Math.abs(number - n);
    if (delta < gap || (delta === gap && number < n)) {
      best = point;
      gap = delta;
    }
  }
  return best;
}
