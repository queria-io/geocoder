// Sample only this Miniflare instance's user isolate between requests.
// Inspector-enabled timings must not be combined with ordinary timings.
import { once } from "node:events";

export async function sampler(mf) {
  const base = await mf.getInspectorURL();
  const origin = "http://127.0.0.1:" + base.port;
  const targets = await (await fetch(origin + "/json/list")).json();
  const target = targets.find((x) => x.id === "core:user:local" || x.id.endsWith("-local"));
  if (!target) throw Error("Cannot find local user isolate");
  const url = new URL(target.webSocketDebuggerUrl);
  if (url.host !== new URL(origin).host || url.protocol !== "ws:")
    throw Error("Unexpected inspector target");
  const socket = new WebSocket(url);
  await once(socket, "open", { signal: AbortSignal.timeout(5000) });
  let id = 0;
  return {
    async sample() {
      const signal = AbortSignal.timeout(5000);
      socket.send(JSON.stringify({ id: ++id, method: "Runtime.getHeapUsage" }));
      for (;;) {
        const [event] = await once(socket, "message", { signal });
        const response = JSON.parse(event.data);
        if (response.id !== id) continue;
        if (response.error) throw Error("Heap sampler unavailable: " + response.error.message);
        const { usedSize, totalSize, embedderHeapUsedSize, backingStorageSize } = response.result;
        return { usedSize, totalSize, embedderHeapUsedSize, backingStorageSize };
      }
    },
    close() {
      socket.close();
    },
  };
}
