import { createClient } from "static-db-builder/client";
import { search } from "../geography/src/sdb.generated";
import { io, type Bucket } from "./store";
export const openAreas = (bucket: Bucket) => createClient(search, io(bucket, "geo"));
export type Areas = Awaited<ReturnType<typeof openAreas>>;
export async function locate(db: Areas, latitude: number, longitude: number) {
  const hits = await db.areas.at({ latitude, longitude });
  const county = hits.find((a) => a.kind === "county");
  const place = hits.find((a) => a.kind === "place");
  const state = county?.st ?? place?.st;
  return {
    state,
    county: county?.name,
    place: place?.name,
    codes: {
      state_geoid: (county ?? place)?.geoid.slice(0, 2),
      county_geoid: county?.geoid,
      place_geoid: place?.geoid,
    },
  };
}
