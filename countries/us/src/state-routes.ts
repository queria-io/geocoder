// Explicit numbered road names only. Never infer the authority of a bare Highway or Route.
const stateLabels: Record<string, string[]> = {
  IA: ["IOWA STATE HWY"],
  IL: ["STATE RT"],
  IN: ["STATE RD"],
  KS: ["KS HWY"],
  KY: ["KY", "KY HWY", "STATE RD"],
  MO: ["STATE RT"],
  NM: ["NM", "NM HWY", "STATE RD"],
  OH: ["ST RT", "ST RTE", "STATE RT", "SH"],
  OK: ["STATE RD"],
  TN: ["STATE RT"],
  TX: ["SH"],
  VT: ["VT ROUTE", "VT RTE"],
  WI: ["STH", "STATE RD"],
  WV: ["STATE RD"],
};

export function stateRoutePoints(road: string, state: string): string[] {
  const labels = stateLabels[state];
  if (!labels) return [];
  const match = road.match(/^([A-Z ]+)[ -](\d+[A-Z]?(?: (?:N|S|E|W|NE|NW|SE|SW))?)$/);
  if (!match) return [];
  const [, label, number] = match;
  const group = state === "TX" && ["FM", "FARM TO MARKET"].includes(label)
    ? ["FM", "FARM TO MARKET"]
    : ["SR", ...labels];
  if (!group.includes(label) && label !== state) return [];
  return group.map((prefix) => prefix + " " + number).filter((key) => key !== road);
}
