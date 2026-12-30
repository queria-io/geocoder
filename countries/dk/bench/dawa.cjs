// Run the archived strict component parser, without querying a service.
const fs = require("node:fs");
const {strict} = require(process.argv[2]);
const counts = {};
for(const r of JSON.parse(fs.readFileSync(process.argv[3]))) {
  const m = strict.exec(r.address);
  const t = counts[r.pattern] ??= {n:0,parsed:0,correct:0};
  t.n++;
  if (m) {
    t.parsed++;
    if(m[1]===r.street && m[2]===r.house_number && m[6]===r.postal_code) t.correct++;
  }
}
console.log(JSON.stringify(counts));
