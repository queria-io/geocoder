// Exercise only the official client-side checks. No request can leave this process.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
globalThis.fetch = async () => ({ ok: true, json: async () => ({ fund: [] }) });
const { AdresseSearchAPI } = await import(pathToFileURL(process.argv[2]));
const client = new AdresseSearchAPI({ token: "offline", inputElement: {} });
for (const panel of process.argv.slice(3)) {
  let rejected = 0;
  const labels = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
  for (const row of labels) {
    try {
      await client.search("adresser", row.address);
    } catch (err) {
      if (!err.message.includes("too long")) throw err;
      rejected++;
    }
  }
  console.log(panel, labels.length, rejected);
}
