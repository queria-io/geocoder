# Evaluation protocol

After data preparation, run python scripts/sources.py --reference and python bench/panel.py. Never upload the cache. The reference is a contiguous WFS sample (first 50 pages, 1,000 features per page). Hold out all BDTRE data from the index. Select orthophoto access observations only. Require a unique explicit civic within the normalized street and municipality, and agreement between the source locality and the current municipality containing the observation. The polygon filters records and supplies an administrative label. It does not supply the target point. This conditions the sample on correct and explicit locality names. Map scale is not ground accuracy. Housing type is unknown.

Assign entire municipalities with SHA256 of it-42/ followed by the six-digit code, modulo 5, zero to check. Keep check closed until the method is fixed. No CAP in this panel. Municipal and matching inputs are self-retrieval controls. Practical variants come from the latter. Omission uses the same matching file against an index built with no civic points in one region.

For an offline municipality control install Addok 1.3.2, DuckDB 2.0.1 and Redis (redislite 6.2.912183 provides redis-server, use setuptools below 81) in a separate environment. Run python bench/offline.py dev. The input is the same city directory, with province context, equal importance and stock processing. No Italian street import or phonetic plug-in. This tests one fallback stage.

Run python bench/score.py .cache/addok-dev.json. Each pair gives percent of all inputs and percent of answers. Error percentiles use nearest rank on answers in metres. Top-k success requires correct municipality and distance within 100 m. All statistics use the first candidate except top-k.
