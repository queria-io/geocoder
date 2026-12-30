# Evaluation protocol

Do not submit the replay panel to a remote service. Run locally after preparing the data.

    python bench/sample.py
    python bench/score.py .cache/dev.json .cache/dev-output.json

The DuckDB hash sample selects at most 200 numbered portals with a valid postcode from each province. Three variants keep original spelling, omit the postcode or add a floor and door with common abbreviations. Split entire municipalities by the first byte of SHA-256 of es-2026/ plus INE code (0–50 reserved). This tests parsing against known points. It gives no independent evidence of entrance accuracy, population representativeness or building use. Use the reserved split once after freezing. Never put raw inputs or row-level results in Git.

Predictions are an ordered array of objects with matching id and results including codes. Score each distance in metres by haversine. Median and nearest-rank percentiles condition on answers. Thresholds, wrong province, municipality and evidence rates include both denominators. Top k means the correct municipality within 100 m in the first k results. A number match describes the reported level, not validation of its location. For a genuinely independent panel, audit upstream lineage and coordinate acquisition, group parcel/building duplicates before splitting and keep the panel outside the entire build.

The optional civic smoke test (bench/public.py) calls only the six hard-coded town halls with a delay between requests. CartoCiudad documents a separate [CSV interface](https://www.idee.es/resources/documentos/Cartociudad/Instrucciones_conversor.pdf) of up to 60,000 rows. No batch uploads were made. The live find endpoint returned HTTP 204 five times and one different number on 2026-12-30 UTC. Do not use these as reference coordinates.
