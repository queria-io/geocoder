// 地番の表 (直下のデータセットの parcel) の行
import type { Str } from "../model/model";

/** parcel の表の 1 行。地番の半角カナは全角にそろえてある */
export type ParcelRow = {
  lg_code: string;
  machiaza_id: string;
  prc_id: string;
  prc_num1: Str;
  prc_num2: Str;
  prc_num3: Str;
  lng: number | null;
  lat: number | null;
};

export const PARCEL_COLUMNS = [
  "lg_code",
  "machiaza_id",
  "prc_id",
  "prc_num1",
  "prc_num2",
  "prc_num3",
  "lng",
  "lat",
];
