const { createRequire } = require("node:module");
const load = createRequire(process.env.PELIAS + "/package.json");
const parser = new (load("./parser/AddressParser"))();
const Tokenizer = load("./tokenization/Tokenizer");
const totals = {};
for (const r of JSON.parse(require("node:fs").readFileSync(process.argv[2]))) {
  const t = new Tokenizer(r.address);
  parser.classify(t);
  parser.solve(t);
  const parts = Object.fromEntries(
    (t.solution[0]?.pair || []).map((c) => [
      c.classification.label,
      c.span.body,
    ]),
  );
  const a = (totals[r.kind] ??= { n: 0, house: 0 });
  a.n++;
  a.house += Number(parts.housenumber === r.house);
}
console.log(JSON.stringify(totals));
