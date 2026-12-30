import { existsSync } from "node:fs";
import { join } from "node:path";

// A companion is valid only for the road snapshot used in this run.
export function roadBands(root, env = process.env) {
  const { BAND_REGION: state, BAND_ROOT: directory } = env;
  if (!state && !directory) return;
  if (!state || !/^[A-Z]{2}$/.test(state))
    throw Error("Set BAND_REGION to the two-letter state code");
  const region = "B" + state;
  const override = env.RURAL_REGION ?? env.HOLDOUT;
  if (override && (state !== override || !directory))
    throw Error("Select the matching BAND_ROOT and BAND_REGION for this regional override");
  const base = directory || root;
  if (!existsSync(join(base, region, "data/manifest.json")))
    throw Error("Missing road band manifest for " + region);
  return { region, base };
}
