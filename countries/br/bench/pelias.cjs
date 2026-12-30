// Run the external parser locally. Only aggregate development counts leave memory.
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const root = resolve(process.argv[2]);
const Parser = require(root + "/parser/AddressParser");
const Tokenizer = require(root + "/tokenization/Tokenizer");
const parser = new Parser();
const rows = readFileSync(".cache/rio/dev.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x));
const normalize = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
const metrics = {
  n: 0,
  parsed: 0,
  street: 0,
  number: 0,
  both: 0,
  city: 0,
  state: 0,
  all: 0,
  errors: 0,
};
for (const { address } of rows) {
  const [, street, number] = address.match(/^(.+), (\d+), Rio de Janeiro - RJ$/s);
  metrics.n++;
  try {
    const t = new Tokenizer(address);
    parser.classify(t);
    parser.solve(t);
    const best = t.solution[0];
    if (!best) continue;
    metrics.parsed++;
    function field(label) {
      return normalize(
        best.pair
          .filter((c) => c.classification.label === label)
          .map((c) => c.span.body)
          .join(" "),
      );
    }
    const road = field("street") === normalize(street);
    const house = field("housenumber") === number;
    const city = field("locality") === "RIO DE JANEIRO";
    const state = field("region") === "RJ";
    metrics.street += Number(road);
    metrics.number += Number(house);
    metrics.both += Number(road && house);
    metrics.city += Number(city);
    metrics.state += Number(state);
    metrics.all += Number(road && house && city && state);
  } catch {
    metrics.errors++;
  }
}
console.log(JSON.stringify(metrics, null, 2));
