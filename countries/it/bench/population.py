"""Post-stratify paired development results within observed Piemonte municipalities."""
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys

import duckdb
from score import distance, score


def summarize(rows, mass):
    counts = Counter(r["code"] for r in rows)
    total = sum(mass[c] for c in counts)
    answered = correct = civic = 0
    distances = []
    for row in rows:
        if not row["answers"]:
            continue
        hit = row["answers"][0]
        code = row["code"]
        w = mass[code] / counts[code]
        answered += w
        correct += w * (hit["codes"]["municipality"] == code)
        civic += w * (hit["match_level"] == "address")
        distances.append((distance(row, hit), w))
    distances.sort()

    def quantile(q):
        running = 0
        for d, w in distances:
            running += w
            if running >= q * answered:
                return round(d, 2)
        return None

    def rates(value):
        return [round(100 * value / total, 4), round(100 * value / answered, 4) if answered else None]

    return dict(n=len(rows), municipalities=len(counts), mass=total,
                answer=rates(answered)[0], municipality=rates(correct), civic=rates(civic),
                p50=quantile(.5), p90=quantile(.9), p95=quantile(.95),
                le100=rates(sum(w for d,w in distances if d<=100)),
                gt1000=rates(sum(w for d,w in distances if d>1000)))


def run(paths):
    db = duckdb.connect(config={"memory_limit":"1GB","threads":1})
    pop = dict(db.execute("""
        select lpad(pro_com,6,'0'),sum(pop21)
        from '.cache/localita.parquet' where cod_reg=1 group by 1
    """).fetchall())
    pairs = [json.loads(Path(path).read_bytes()) for path in paths]
    if not pairs or not pairs[0]:
        raise ValueError("Missing comparison data")
    for pair in zip(*pairs, strict=True):
        inputs = [{k:v for k,v in r.items() if k!='answers'} for r in pair]
        if any(x != inputs[0] for x in inputs):
            raise ValueError("Unpaired inputs")
    counts = Counter(r["code"] for r in pairs[0])
    common = {c:pop[c] for c in counts if pop.get(c,0)>0}
    result = dict(census_population=sum(pop.values()), represented=sum(common.values()),
                  unmatched_rows=sum(n for c,n in counts.items() if c not in common),
                  largest_share_pct=round(100*max(common.values())/sum(common.values()),2))
    for path, panel in zip(paths, pairs):
        rows = [r for r in panel if r["code"] in common]
        strata = defaultdict(list)
        for r in rows:
            size = common[r["code"]]
            band = next((str(t) for t in [5000,20000,100000] if size<t), "larger")
            strata[band].append(r)
        result[Path(path).stem] = dict(
            equal=summarize(rows,dict.fromkeys(common,1)), population=summarize(rows,common),
            by_population={k:dict(municipalities=len({r["code"] for r in sample}), **score(sample))
                           for k,sample in strata.items()})
    return result


if __name__ == "__main__":
    print(json.dumps(run(sys.argv[1:]),indent=2))
