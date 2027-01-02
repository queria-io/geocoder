// Sample only the local application isolate. Never log request or response data.
export async function sampleHeap(mf) {
  const url = await mf.getInspectorURL();
  url.protocol = "http:";
  const targets = await (await fetch(new URL("/json/list", url))).json();
  const target = targets.find((t) => t.id === "core:user:local");
  if (!target) throw Error("Local Worker inspector unavailable");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let count = 0,
    pending = false,
    last,
    peak = 0,
    allocated = 0,
    backing = 0,
    failed = false;
  function poll() {
    if (!pending) {
      pending = true;
      socket.send(JSON.stringify({ id: count + 1, method: "Runtime.getHeapUsage" }));
    }
  }
  socket.onmessage = (e) => {
    const { result: v, id, error } = JSON.parse(e.data);
    if (!id) return;
    pending = false;
    if (error) {
      failed = true;
      return;
    }
    last = v.usedSize + v.embedderHeapUsedSize + v.backingStorageSize;
    count++;
    peak = Math.max(peak, last);
    backing = Math.max(backing, v.backingStorageSize);
    allocated = Math.max(allocated, v.totalSize + v.embedderHeapUsedSize + v.backingStorageSize);
  };
  poll();
  const timer = setInterval(poll, 5);
  return () => {
    clearInterval(timer);
    socket.close();
    if (failed || !count || !Number.isFinite(peak)) throw Error("Heap sampling failed");
    return {
      samples: count,
      peak_used: peak,
      peak_allocated: allocated,
      peak_backing: backing,
      last_used: last,
    };
  };
}
