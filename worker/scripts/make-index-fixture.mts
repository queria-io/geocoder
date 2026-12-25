// テストの索引 (test/fixture-index/) を作る。本番と同じ設定 (sdb.config.ts) で、表だけを小さなものに差し替える
// 使い方 (worker/ で): node --import tsx scripts/make-index-fixture.mts
import { cp, rm } from "node:fs/promises";

import { buildProject, describeSource, type SourcePlugin } from "static-db-builder/build";

import config from "../sdb.config.ts";
import { indexSource } from "./index-source.ts";

const VERSION = "01a196c3-445e-72dd-a258-2c4a98588ebd";
const OUT = "test/fixture-index";

/** 町字 1310160023000 の地番は複数のブロックにまたがる行数、ほかは数行にする */
const TABLES = {
  "address.parcels": `
    select '1310160023000' as street_address_code, lpad(i::varchar, 15, '0') as land_id,
      i || '-1' as land_number, 139.7::double + i / 1e6 as longitude, 35.6::double as latitude
    from range(1, 9001) t(i)
    union all select '1310160024000', '000010000000000', '1', null, null
    union all select '1310160024000', '000010000100000', '1-1', 139.75, 35.68`,
  "address.residential_addresses": `
    select '1310160023000' as street_address_code, '001' as block_id, r.id as residence_id,
      null::varchar as residence_branch_id, '1' as block_number, r.number as residence_number,
      139.75::double as longitude, 35.68::double as latitude
    from (values ('002', '2'), (null, null), ('001', '1')) r(id, number)`,
  "address.index_number": `
    select 7::bigint as area_id, '1' as number, 'land_number' as point_type, 'address_br' as source,
      r.rank::int as rank, null::varchar as street_address_id, r.longitude, 35.68::double as latitude
    from (values (3, 139.76::double), (1, 139.77), (1, 139.75)) r(rank, longitude)`,
  "address.index_residence_exact": `
    select 7::bigint as area_id, '1-2' as number, 'residence_number' as point_type,
      'municipal_residential_address' as source, 4::int as rank, '0023000' as street_address_id,
      '001' as block_id, 139.75::double as longitude, 35.68::double as latitude`,
  "town.towns": `
    select '131016' as local_government_code, t.id as street_address_id, '東京都' as prefecture,
      null::varchar as county, '千代田区' as city, null::varchar as ward,
      '丸の内' as larger_section_town, t.chome, null::varchar as small_administrative_unit,
      false as is_kyoto_street, null::varchar as street_address_qualifier, true as has_chome,
      1::int as residence_count, 1::int as parcel_count, true as displayed_address_flag,
      false as has_land_numbers, '1000005' as postal_code, t.id as land_numbering_street_address_id,
      true as is_parcel_unique, 139.76::double as longitude, 35.68::double as latitude,
      'Tokyo' as prefecture_en, null::varchar as county_en, 'Chiyoda-ku' as city_en,
      null::varchar as ward_en, 'Marunouchi' as larger_section_town_en,
      t.number as chome_number, null::varchar as small_administrative_unit_en
    from (values ('0023002', '二丁目', '2'), ('0023001', '一丁目', '1')) t(id, chome, number)`,
  "town.index_area": `
    select 7::bigint as area_id, '131016' as local_government_code, a.id as street_address_id,
      '丸の内一丁目' as name, null::varchar as numbering_name, true as has_own_point,
      139.76::double as longitude, 35.68::double as latitude
    from (values (null), ('0023001')) a(id)`,
  "town.index_town_name": `
    select '丸の' as name_key, '丸の内' as name, '131016' as local_government_code, n.chome::int as chome,
      null::varchar as small_administrative_unit, n.numbers
    from (values (null, null), (2, [1, 2]), (1, [1])) n(chome, numbers)`,
};

const source: SourcePlugin = {
  async snapshot({ db }) {
    await db.run(
      "attach ':memory:' as fixture; create schema fixture.address; create schema fixture.town",
    );
    for (const [name, sql] of Object.entries(TABLES))
      await db.run(`create table fixture.${name} as ${sql}`);
    const relation = "fixture.address.parcels";
    const schema = await describeSource(db, relation);
    return { version: VERSION, primary: "parcels", tables: { parcels: { relation, schema } } };
  },
};

await buildProject({ ...config, source: indexSource(source) });
await rm(OUT, { recursive: true, force: true });
await cp(".sdb/build", OUT, { recursive: true });
