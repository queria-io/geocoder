import { readFileSync, writeFileSync } from "node:fs";
import { parsePoint } from "../src/points";
import { norm } from "../src/search";
import { createHash } from "node:crypto";
const raw = readFileSync(".cache/rio/dev.jsonl", "utf8");
if (
  createHash("sha256").update(raw).digest("hex") !==
  "6c17d7bea31b7a994166c89b1402a75c0f6c3719ecf0bd2d2c6a244ab47867c5"
)
  throw Error("Split changed");
const input = raw
  .trim()
  .split("\n")
  .map((x) => JSON.parse(x))
  .sort((a, b) => a.address.localeCompare(b.address));
const errors = JSON.parse(readFileSync(".cache/errors.json", "utf8"));
if (errors.length !== input.length) throw Error("Missing predictions");
const gaps = input.flatMap((r, i) =>
  errors[i]
    ? []
    : [
        {
          street: parsePoint(norm(r.address))?.street ?? null,
          n: parsePoint(norm(r.address))?.number ?? null,
          lat: r.latitude,
          lon: r.longitude,
        },
      ],
);
writeFileSync(".cache/gaps.jsonl", gaps.map((g) => JSON.stringify(g)).join("\n") + "\n");
