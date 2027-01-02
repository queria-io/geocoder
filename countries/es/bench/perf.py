import json, sys, statistics, math

for f in sys.argv[1:]:
    d = json.load(open(f))

    def summary(v):
        return {
            k: round(statistics.mean(row[k] for row in v), 2)
            for k in ("ms", "reads", "bytes", "waves", "workerdCpuMs")
            if all(row[k] != None for row in v)
        }

    def perc(p):
        times = sorted(row["ms"] for row in d[1:-1])
        return times[math.ceil(len(times) * p) - 1]

    print(
        f,
        dict(
            cold=summary(d[:1]),
            second=summary(d[1:2]),
            single=summary(d[1:-1]),
            p50=perc(0.5),
            p95=perc(0.95),
            p99=perc(0.99),
            batch=summary(d[-1:]),
            failures=sum(r["status"] != 200 for r in d),
            maxRSS=max(r.get("processHwmKiB") or 0 for r in d),
            maxHeap=max((r.get("heap") or 0) + (r.get("backing") or 0) for r in d),
        ),
    )
