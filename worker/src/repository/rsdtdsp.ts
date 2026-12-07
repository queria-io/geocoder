// 住居表示の表 (直下のデータセットの rsdtdsp) の行
import type { Str } from "../model/model";

/** rsdtdsp の表の 1 行。街区だけの行は rsdt_id・rsdt_num が null */
export type RsdtdspRow = {
  lg_code: string;
  machiaza_id: string;
  blk_id: string;
  rsdt_id: Str;
  rsdt2_id: Str;
  blk_num: Str;
  rsdt_num: Str;
  rsdt_num2: Str;
  lng: number | null;
  lat: number | null;
};

export const RSDTDSP_COLUMNS = [
  "lg_code",
  "machiaza_id",
  "blk_id",
  "rsdt_id",
  "rsdt2_id",
  "blk_num",
  "rsdt_num",
  "rsdt_num2",
  "lng",
  "lat",
];

/** rsdtdsp の表を絞る列の値 (lg_code と machiaza_id をつないだもの) */
export const machiazaKey = (lgCode: string, machiazaId: string): string => lgCode + machiazaId;
