import { env, exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import fixture from "./fixture-postal.parquet";

const base = "https://geocoder.test/v1/postal-codes/";
const root = "datasets/queria/zipcode/";
const commit = "01a2cc12-1874-72f4-b01d-2e0b1ecd24aa";
const lookup = (code: string) => exports.default.fetch(base + code);

async function publish(data: ArrayBuffer, rows: number) {
  const path = "tables/test.parquet";
  const manifest = JSON.stringify({
    $schema: "https://fdl.queria.io/schemas/v2/manifest.json",
    name: "zipcode",
    "fdl:commit": commit,
    created: "2026-12-31T00:00:00Z",
    resources: [
      { name: "addresses.postal_addresses", "fdl:files": [{ path, bytes: data.byteLength, rows }] },
    ],
  });
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(manifest));
  const catalog = {
    resources: [
      {
        "fdl:commit": commit,
        "fdl:version": "1.0.0",
        hash:
          "sha256:" +
          Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, "0")).join(""),
      },
    ],
  };
  await env.DATA.put(root + path, data);
  await env.DATA.put(root + "datapackage-" + commit + ".json", manifest);
  await env.DATA.put(root + "datapackage.json", JSON.stringify(catalog));
}

it("全候補を町域の原文順に返し、事業所や階の欠損を null のまま残す", async () => {
  await publish(fixture, 5);
  const response = await lookup("001-2345");
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body).toMatchObject({
    results: [{ postal_code: "0012345", town: "東", office_name: null }, { town: "西" }],
    source: { dataset: "queria/zipcode", version: commit },
  });
  expect(await (await lookup("0012345")).json()).toEqual(body);
  expect(await (await lookup("0012346")).json()).toMatchObject({
    results: [{ building: "ビル", floor: "１階" }],
  });
  expect(await (await lookup("0012347")).json()).toMatchObject({
    results: [{ kind: "office", office_name: "試験局", town: null, office_name_kana: null }],
  });
  expect(await (await lookup("0012348")).json()).toMatchObject({
    results: [{ kind: "po_box", address_detail: "（私書箱）" }],
  });
  expect((await lookup("0000000")).status).toBe(404);
});

it("郵便番号の桁数、ハイフンの位置、クエリ名、メソッドを検査する", async () => {
  for (const code of ["123456", "0012-345", "００１２３４５", "0012345?limit=1"]) {
    const res = await lookup(code);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_request" } });
  }
  expect((await exports.default.fetch(base + "0012345", { method: "POST" })).status).toBe(405);
});

it("郵便番号データの読み取り失敗を未掲載と区別する", async () => {
  await publish(fixture, 6);
  const response = await lookup("0012345");
  expect(response.status).toBe(500);
  expect(await response.json()).toMatchObject({ error: { code: "internal" } });
});

it("地域と種別を絞り込み、未掲載と条件に該当しない場合を区別する", async () => {
  await publish(fixture, 5);
  expect(await (await lookup("0012345?prefecture_code=01&kind=area")).json()).toMatchObject({
    count: 2,
  });
  expect(
    await (
      await lookup("0012347?prefecture_code=13&local_government_code=01101&kind=office")
    ).json(),
  ).toMatchObject({ count: 1 });
  expect(await (await lookup("0012348?prefecture_code=13")).json()).toMatchObject({
    count: 0,
    results: [],
  });
  expect(await (await lookup("0012348?kind=office")).json()).toMatchObject({
    count: 0,
    results: [],
  });
  for (const bad of [
    "prefecture_code=1",
    "kind=building",
    "version=../bad",
    "local_government_code=132129",
    "kind=area&kind=office",
  ]) {
    expect((await lookup("0012345?" + bad)).status).toBe(400);
  }
});

it("公開されたバージョンだけを指定でき、失効・撤回・未掲載のバージョンを最新のバージョンで代替しない", async () => {
  await publish(fixture, 5);
  const pinned = "0012345?version=" + commit;
  const catalog = await (await env.DATA.get(root + "datapackage.json"))!.json<{
    resources: Record<string, string>[];
  }>();
  const other = {
    ...catalog.resources[0],
    "fdl:commit": commit.slice(0, -1) + "b",
    "fdl:version": "1.0.1",
  };
  const update = async (records: Record<string, string>[]) =>
    env.DATA.put(root + "datapackage.json", JSON.stringify({ resources: [other, ...records] }));
  await update(catalog.resources);
  expect(await (await lookup(pinned)).json()).toMatchObject({
    count: 2,
    source: { version: commit },
  });
  for (const flag of ["fdl:withdrawn", "fdl:expired"]) {
    await update([{ ...catalog.resources[0], [flag]: "2027-01-01T00:00:00Z" }]);
    expect((await lookup(pinned)).status).toBe(404);
  }
  await update([]);
  expect((await lookup(pinned)).status).toBe(404);
});
