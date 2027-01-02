import { readFileSync } from "node:fs";
import { score, type Label } from "./score";
const save = process.env.SAVE === "1";
const national = process.env.NATIONAL === "1";
const rows: Label[] = JSON.parse(
  readFileSync(
    save ? ".cache/save-check.json" : national ? ".cache/paired.json" : ".cache/dev.json",
    "utf8",
  ),
);
console.log(
  JSON.stringify(
    score(
      national || save
        ? rows
        : rows.filter((x) => ["0101", "0825"].includes(x.local_government_code)),
      JSON.parse(readFileSync(".cache/comparator.json", "utf8")),
    ),
  ),
);
