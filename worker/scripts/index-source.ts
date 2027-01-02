import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describeSource, type SourcePlugin, type SourceTable } from "static-db-builder/build";

import { PARCEL_GROUPS } from "../src/data/parcel-groups.ts";

type View = { from: string; columns: string; where?: string };

const PARCEL_COLUMNS = "street_address_code, land_id, land_number, longitude, latitude";

/**
 * 索引の表と、元のデータセットの表・列。Worker が読む列だけを入れる。
 * 町字・地番・住居表示の町字 ID は street_address_code から分かるので入れない (src/data/indexed.ts が戻す)。
 * 地番は、都道府県コードを PARCEL_GROUPS で割った余りごとの表 (parcels_0 など) に分ける
 */
const VIEWS: Record<string, View> = {
  ...Object.fromEntries(
    Array.from({ length: PARCEL_GROUPS }, (_, group) => [
      `parcels_${group}`,
      {
        from: "address.parcels",
        columns: PARCEL_COLUMNS,
        where: `left(street_address_code, 2)::int % ${PARCEL_GROUPS} = ${group}`,
      },
    ]),
  ),
  residential_addresses: {
    from: "address.residential_addresses",
    columns: `street_address_code, block_id, residence_id, residence_branch_id, block_number,
      residence_number, longitude, latitude`,
  },
  index_number: {
    from: "address.index_number",
    columns: "area_id, number, point_type, source, rank, street_address_id, longitude, latitude",
  },
  index_residence_exact: {
    from: "address.index_residence_exact",
    columns: `area_id, number, point_type, source, rank, street_address_id, block_id, longitude,
      latitude`,
  },
  towns: {
    from: "town.towns",
    columns: `local_government_code,
      local_government_code || street_address_id as street_address_code, prefecture, county, city, ward,
      larger_section_town, chome, small_administrative_unit, is_kyoto_street,
      street_address_qualifier, has_chome, residence_count, parcel_count, displayed_address_flag,
      has_land_numbers, postal_code, land_numbering_street_address_id, is_parcel_unique, longitude,
      latitude, prefecture_en, county_en, city_en, ward_en, larger_section_town_en, chome_number,
      small_administrative_unit_en`,
  },
  index_area: {
    from: "town.index_area",
    columns: `area_id, local_government_code, street_address_id, name, numbering_name,
      has_own_point, longitude, latitude`,
  },
  index_town_name: {
    from: "town.index_town_name",
    columns: "name_key, name, local_government_code, chome, small_administrative_unit, numbers",
  },
};

/** fdl mirror が作るローカル Iceberg を読む。数千ファイルを繰り返し読んでも配信元に再接続しない。 */
export const geocoderDataset = (folder: string, version?: string): SourcePlugin => ({
  async snapshot({ db }) {
    const list = JSON.parse(await readFile(resolve(folder, "datapackage.json"), "utf8"));
    const entry = list.resources[0];
    const commit = entry?.["fdl:commit"];
    if (
      list.resources.length !== 1 ||
      typeof commit !== "string" ||
      !/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(commit)
    )
      throw Error("Invalid mirror");
    if (
      version &&
      version !== "latest" &&
      version !== (entry["fdl:version"] ?? entry.name) &&
      version !== commit
    )
      throw Error("Run fdl mirror for the requested version");
    await db.run("INSTALL iceberg; LOAD iceberg");
    await db.run("attach ':memory:' as geocoder");
    for (const table of new Set(Object.values(VIEWS).map(({ from }) => from))) {
      const path = resolve(
        folder,
        ".fdl-mirror",
        commit,
        table,
        "metadata/v1.metadata.json",
      ).replaceAll("'", "''");
      await db.run("create schema if not exists geocoder." + table.split(".")[0]);
      await db.run(
        "create view geocoder." + table + " as select * from iceberg_scan('" + path + "')",
      );
    }
    const relation = "geocoder.address.parcels";
    const parcels = { relation, schema: await describeSource(db, relation), stored: true };
    return { version: commit, createdAt: entry.created, primary: "parcels", tables: { parcels } };
  },
});

/**
 * データセットの表から、索引に入れる列だけを読む。SDB は表を一時領域に写してから索引を作るので、使わない列を先に
 * 落としてディスクを節約する。地番の表 (約 2 億行) の並べ替えは SDB の既定のメモリ (2 GB) に収まらないので、上限も上げる
 */
export const indexSource = (source: SourcePlugin): SourcePlugin => ({
  async snapshot(context) {
    const { db } = context;
    await db.run("set memory_limit = '8GB'");
    const found = await source.snapshot({ ...context, table: "parcels", requested: ["parcels"] });
    const { parcels } = found.tables;
    // 開いたカタログの名前を受け取り、2 つのスキーマの表を直接読む
    const [catalog] = parcels.relation.split(".");
    const tables: Record<string, SourceTable> = {};
    for (const [name, { from, columns, where = "true" }] of Object.entries(VIEWS)) {
      const relation = `source_${name}`;
      await db.run(
        `create temp view ${relation} as select ${columns} from ${catalog}.${from} where ${where}`,
      );
      tables[name] = { ...parcels, relation, schema: await describeSource(db, relation) };
    }
    return { ...found, primary: "parcels_0", tables };
  },
});
