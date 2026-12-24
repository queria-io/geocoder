/**
 * 地番の索引 (../../sdb.config.ts) を分ける数。約 2 億行を 1 つにすると 2 GB になり、SDB が R2 に置けるファイルの
 * 上限 (1 GiB) を超えるので、都道府県コードをこの数で割った余りごとに分ける
 */
export const PARCEL_GROUPS = 4;

/** street_address_code の行が入る組 */
export const parcelGroup = (code: string): number => Number(code.slice(0, 2)) % PARCEL_GROUPS;
