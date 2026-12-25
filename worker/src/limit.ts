/**
 * items を最大 limit 件ずつ並べて処理し、items と同じ順で返す。1 件でも失敗したら、残りは始めずに投げる
 */
export const mapLimit = async <T, R>(
  items: readonly T[],
  limit: number,
  f: (item: T) => Promise<R>,
): Promise<R[]> => {
  const out = Array.from<R>({ length: items.length });
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await f(items[i]);
      } catch (error) {
        next = items.length;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return out;
};

/** 処理を最大 limit 件ずつ動かす口。空きが無ければ、前の処理が終わるまで順に待つ */
export const limiter = (limit: number) => {
  const waiting: (() => void)[] = [];
  let running = 0;
  return async <T>(f: () => Promise<T>): Promise<T> => {
    // 空いた枠は次の処理に直接渡す (running を減らさない)
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    else running++;
    try {
      return await f();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
};

export type Limiter = ReturnType<typeof limiter>;
