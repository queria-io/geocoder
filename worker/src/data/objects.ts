// 読み取るバケットとプレフィックスは Worker の設定で固定する。
export type Store = {
  text(key: string): Promise<string | null>;
  size(key: string): Promise<number | null>;
  range(key: string, offset: number, length: number): Promise<ArrayBuffer>;
};

export const retryOnce = async <T>(read: () => Promise<T>) => {
  try {
    return await read();
  } catch {
    return read();
  }
};

export const r2Store = (bucket: R2Bucket, prefix = ""): Store => ({
  text: (key) => retryOnce(async () => (await bucket.get(prefix + key))?.text() ?? null),
  size: (key) => retryOnce(async () => (await bucket.head(prefix + key))?.size ?? null),
  range: (key, offset, length) =>
    retryOnce(async () => {
      const value = await bucket.get(prefix + key, { range: { offset, length } });
      if (!value) throw new Error("Not found: " + key);
      const data = await value.arrayBuffer();
      if (data.byteLength !== length) throw new Error("Incomplete range: " + key);
      return data;
    }),
});
