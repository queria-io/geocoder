# Evaluation protocol

Do not submit the replay panel to a remote service. Run locally after preparing the data.

    python bench/sample.py
    python bench/score.py .cache/dev.json .cache/dev-output.json

The DuckDB hash sample selects at most 200 numbered portals with a valid postcode from each province. Three variants keep original spelling, omit the postcode or add a floor and door with common abbreviations. Split entire municipalities by the first byte of SHA-256 of es-2026/ plus INE code (0–50 reserved). This tests parsing against known points. It gives no independent evidence of entrance accuracy, population representativeness or building use. Use the reserved split once after freezing. Never put raw inputs or row-level results in Git.

Predictions are an ordered array of objects with matching id and results including codes. Score each distance in metres by haversine. Median and nearest-rank percentiles condition on answers. Thresholds, wrong province, municipality and evidence rates include both denominators. Top k means the correct municipality within 100 m in the first k results. A number match describes the reported level, not validation of its location. For a genuinely independent panel, audit upstream lineage and coordinate acquisition, group parcel/building duplicates before splitting and keep the panel outside the entire build.

The optional civic smoke test (bench/public.py) calls only the six hard-coded town halls with a delay between requests. CartoCiudad documents a separate [CSV interface](https://www.idee.es/resources/documentos/Cartociudad/Instrucciones_conversor.pdf) of up to 60,000 rows. No batch uploads were made. The live find endpoint returned HTTP 204 five times and one different number on 2026-12-30 UTC. Do not use these as reference coordinates.

## Commands

From this directory, after the national build, use the same pinned dependencies for all commands.

```sh
python bench/sample.py
node_modules/.bin/tsx bench/run.ts dev
python bench/score.py .cache/dev.json .cache/dev-output.json >.cache/dev-metrics.json
python bench/errors.py .cache/dev-output.json
python bench/scenarios.py
node_modules/.bin/tsx bench/run.ts stress
python bench/score.py .cache/stress.json .cache/stress-output.json >.cache/stress-metrics.json
REGIONS=48,52 ./scripts/build.sh
node_modules/.bin/tsx bench/run.ts omitted
python bench/score.py .cache/omitted.json .cache/omitted-output.json >.cache/omitted-metrics.json
```

The small index omits the 50 other province groups. The omission panel draws ten development records each from those 50, without replacement. This severe test also removes the corresponding street evidence. For the reserved replay use check instead of dev in the run and score commands after freezing the code. The runner caches complete local files for scoring only. Do not use its process size or timing as an estimate of the Worker.

For a local profile use `PROFILE=.cache/dev.json SINGLES=100 node bench/local.mjs es 100 >.cache/profile.json` followed by `python bench/perf.py .cache/profile.json`. Substitute 0 for the final argument for the baseline. The harness picks evenly spaced development inputs, repeats the cold request and issues one POST of 25. Reported waves count non-overlapping groups of active reads. They are a proxy for serial waits. Process CPU counters are coarse and include runtime work. Sampled heap and backing storage omit native overhead. Process high-water RSS includes the entire test runtime. None is a billed CPU or peak isolate measurement.
