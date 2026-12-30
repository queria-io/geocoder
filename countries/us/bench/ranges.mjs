// Count the union of half-open intervals separately for each object.
// Keep paths and offsets local to the measurement, never in its output.
export function rangeProfile() {
  const files = new Map();
  let bytes = 0;
  return {
    add(path, offset, length) {
      if (!length) return;
      const intervals = files.get(path) ?? [];
      intervals.push([offset, offset + length]);
      files.set(path, intervals);
      bytes += length;
    },
    summary() {
      let uniqueBytes = 0;
      for (const intervals of files.values()) {
        let end = 0;
        for (const [start, stop] of intervals.sort((a, b) => a[0] - b[0])) {
          uniqueBytes += Math.max(0, stop - Math.max(start, end));
          end = Math.max(end, stop);
        }
      }
      return { uniqueBytes, repeatedBytes: bytes - uniqueBytes };
    },
  };
}
