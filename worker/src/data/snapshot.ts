// バージョンの選択・目録の SHA-256 検証は FDL に、Avro と削除ベクトルの解釈は Icebird に任せる。
import { ExpiredError, resolve, type Manifest, type Resource } from "@queria-io/fdl";
import { parseIcebergJson } from "icebird/src/json.js";
import { icebergManifests } from "icebird";
import { puffinReadDeletionVector } from "icebird/src/puffin/puffin.js";
import type { TableMetadata } from "icebird/src/types.js";
import type { Store } from "./objects";

type Ref = { key: string; bytes: number; rows: number };
export type DataFile = Ref & {
  columns?: { id: number; name: string; type: string }[];
  deletes?: Ref;
  deleted?: Set<bigint>;
};
export type Version = {
  commit: string;
  created: string;
  manifest: Manifest;
  iceberg?: Map<string, DataFile[]>;
};
type Field = { name: string; "fdl:id": number; "fdl:type": string };
type Legacy = { path: string; bytes: number; rows: number; deletes?: Legacy };
type Table = Resource & { schema?: { fields: Field[] }; "fdl:files"?: Legacy[] };

function safe(key: string) {
  if (
    !key ||
    [...key].some((c) => c.charCodeAt(0) < 32) ||
    /[\\?#]|%(?:25|2e|2f|5c)/i.test(key) ||
    key.split("/").some((p) => !p || p === ".." || p === ".")
  )
    throw Error("Invalid object key");
  return key;
}

const columns = (table: Table) =>
  table.schema?.fields.map((f) => ({ id: f["fdl:id"], name: f.name, type: f["fdl:type"] }));
const legacyRef = (f: Legacy) => ({ key: safe(f.path), rows: f.rows, bytes: f.bytes });
export function tableFiles(version: Version, name: string) {
  const table: Table | undefined = version.manifest.resources.find((r) => r.name === name);
  if (!table) return;
  if (table["fdl:files"] === undefined) return version.iceberg?.get(name);
  const fields = columns(table);
  return table["fdl:files"].map((f): DataFile => ({
    ...legacyRef(f),
    columns: fields,
    ...(f.deletes ? { deletes: legacyRef(f.deletes) } : {}),
  }));
}

function count(value: number | bigint) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw Error("Invalid file count");
  return n;
}

// URL は格納先を表す識別子としてだけ使う。ミラーと配信元で同じ R2 キーを引く。
async function inventory(store: Store, commit: string, table: Table) {
  const [schema, name] = table.name.split(".");
  const response = await store.text(
    "rest/" + commit + "/v1/namespaces/" + schema + "/tables/" + name,
  );
  if (!response) throw Error("Missing Iceberg table " + table.name);
  const { metadata }: { metadata: TableMetadata } = parseIcebergJson(response);
  const prefix = "catalog/" + commit + "/" + table.name + "/";
  const location = metadata.location + "/";
  if (!location.endsWith("/" + prefix)) throw Error("Unexpected table location");
  const root = location.slice(0, -prefix.length);
  const fields = columns(table);
  const current = metadata.schemas.find((x) => x["schema-id"] === metadata["current-schema-id"]);
  if (
    !current ||
    !fields?.every((f) => current.fields.some((c) => c.id === f.id && c.name === f.name))
  )
    throw Error("Iceberg column mismatch");
  if (metadata["current-snapshot-id"] == null || metadata["current-snapshot-id"] === -1) return [];
  const read = async (url: string, size?: number) => {
    if (!url.startsWith(location)) throw Error("Unexpected metadata URL");
    const key = safe(url.slice(root.length));
    const bytes = size ?? (await store.size(key));
    if (bytes === null || bytes > 32 * 1024 * 1024) throw Error("Invalid metadata size: " + key);
    return store.range(key, 0, bytes);
  };
  const manifests = await icebergManifests({ metadata, resolver: { reader: read } });
  const files = new Map<string, DataFile>();
  const vectors = [];
  for (const { entries } of manifests)
    for (const entry of entries) {
      if (entry.status === 2) continue;
      const f = entry.data_file;
      if (f.content === 0) {
        if (
          !f.file_path.startsWith(root + "tables/") ||
          files.has(f.file_path) ||
          f.file_format.toLowerCase() !== "parquet"
        )
          throw Error("Invalid data file");
        const key = safe(f.file_path.slice(root.length));
        // dbt の入れ替え後も物理パスに __dbt_tmp が残る。所属はマニフェストで決める。
        files.set(f.file_path, {
          key,
          bytes: count(f.file_size_in_bytes),
          rows: count(f.record_count),
          columns: fields,
        });
      } else if (
        f.content === 1 &&
        f.file_path === location + "data/deletes.puffin" &&
        f.referenced_data_file &&
        f.content_offset != null &&
        f.content_size_in_bytes != null
      ) {
        vectors.push({
          ref: f.referenced_data_file,
          offset: f.content_offset,
          length: f.content_size_in_bytes,
          rows: count(f.record_count),
        });
      } else throw Error("Unsupported Iceberg delete file");
    }
  if (vectors.length) {
    const blob = await read(location + "data/deletes.puffin");
    let remaining = 1_000_000;
    for (const { ref, offset, length, rows } of vectors) {
      const target = files.get(ref);
      remaining -= rows;
      if (!target || target.deleted || rows > target.rows || remaining < 0)
        throw Error("Invalid deletion vector");
      const deleted = await puffinReadDeletionVector(blob, {
        offset,
        length,
        referencedDataFile: ref,
      });
      if (deleted.size !== rows) throw Error("Unexpected deletion count");
      target.deleted = deleted;
    }
  }
  return [...files.values()];
}

async function dataset(store: Store, version: string) {
  const base = "https://geocoder.invalid/";
  const legacy = new Map<string, string>();

  const selected = await resolve(base, {
    version,
    fetch: async (url) => {
      if (!url.startsWith(base)) throw Error("Unexpected FDL URL");
      const key = safe(url.slice(base.length));
      const text =
        (await store.text(legacy.get(key) ?? key)) ??
        (key === "datapackage-" + version + ".json"
          ? await store.text(safe("commits/" + version + ".json"))
          : null);
      if (text === null) return new Response(null, { status: 404 });
      if (key === "datapackage.json") {
        const list: { resources: Resource[] } = JSON.parse(text);
        for (const r of list.resources) {
          const id = r["fdl:commit"];
          if (typeof id === "string" && r.path === "commits/" + id + ".json")
            legacy.set("datapackage-" + id + ".json", safe(r.path));
          else if (r.path !== undefined && r.path !== "datapackage-" + id + ".json")
            throw Error("Invalid listed path");
        }
      }
      // 索引用に commits/ の目録だけを保持した初期のバケットにも対応する。
      if (key === "datapackage-" + version + ".json" && !legacy.has(key)) {
        const original = JSON.parse(text);
        if (original.$schema?.endsWith("/profiles/2/datapackage.json"))
          return Response.json({
            ...original,
            $schema: "https://fdl.queria.io/schemas/v2/manifest.json",
            name: original.name ?? "geocoder",
          });
      }
      return new Response(text);
    },
  });
  const path = legacy.get("datapackage-" + selected.commit + ".json");
  if (!path) return selected;

  // alpha.8 の profiles/2 は SDK の describe() の対象外。元のバイト列で照合する。
  return {
    ...selected,
    async describe(): Promise<Manifest> {
      const text = await store.text(path);
      if (!text || !selected.hash) throw Error("Missing legacy manifest or hash");
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      if (
        "sha256:" +
          Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("") !==
        selected.hash
      )
        throw Error("Legacy hash mismatch");
      const doc: Manifest = JSON.parse(text);
      if (doc["fdl:withdrawn"] !== undefined || doc["fdl:expired"] !== undefined)
        throw new ExpiredError("Version unavailable");
      if (
        doc["fdl:commit"] !== selected.commit ||
        (selected.id !== undefined && selected.id !== (doc.id ?? doc["fdl:id"])) ||
        !Array.isArray(doc.resources) ||
        !/(?:profiles\/2\/datapackage|schemas\/v2\/manifest)\.json$/.test(doc.$schema)
      )
        throw Error("Invalid legacy manifest");
      return doc;
    },
  };
}

async function load(
  store: Store,
  pin: Awaited<ReturnType<typeof dataset>>,
  names: readonly string[],
): Promise<Version> {
  const manifest = await pin.describe();
  const iceberg = new Map<string, DataFile[]>();
  const pending = manifest.resources.filter(
    (r) => names.includes(r.name) && r["fdl:files"] === undefined,
  );
  // 同時に開く表を制限して Worker のメモリ消費を抑える。
  for (let i = 0; i < pending.length; i += 3) {
    await Promise.all(
      pending
        .slice(i, i + 3)
        .map(async (table) => iceberg.set(table.name, await inventory(store, pin.commit, table))),
    );
  }
  return { manifest, commit: pin.commit, created: manifest.created, iceberg };
}

export function follow<T>(
  store: Store,
  derive: (version: Version) => T,
  revision: string,
  names: readonly string[],
) {
  let ready: { commit: string; value: T } | undefined;
  let next = 0;
  async function update() {
    next = Date.now() + 60_000;
    try {
      const pin = await dataset(store, revision);
      if (!ready || ready.commit !== pin.commit)
        ready = { commit: pin.commit, value: derive(await load(store, pin, names)) };
      return ready;
    } catch (error) {
      if (error instanceof ExpiredError) ready = undefined;
      throw error;
    }
  }
  return async (later: (p: Promise<unknown>) => void) => {
    if (!ready) return update();
    if (Date.now() >= next) later(update());
    return ready;
  };
}
