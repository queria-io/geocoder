# 正引きのベンチマークの住所 (bench/golden/truth-forward.csv のうち Wikidata 以外の 1,420 件) を Google Geocoding API に
# 入力し、BENCHMARK.md の比較表と同じ指標を出す。
# Google の利用規約にしたがい、返された座標・住所はファイルに書かず、集計した値だけを出力する。
# 使い方: GOOGLE_MAPS_API_KEY=$(op read op://Development/google-maps/GOOGLE_MAPS_API_KEY) uv run --with 'duckdb>=1.4,<2' python worker/bench/google.py
# 呼び出しは 1 回の実行で 1,420 回 (Geocoding API の無料枠は月 1 万回)。パラメータは language=ja・region=jp
import csv, json, math, os, statistics, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import duckdb

here = os.path.dirname(os.path.abspath(__file__))
KEY = os.environ["GOOGLE_MAPS_API_KEY"]
data = "https://data.queria.io/datasets/queria"

# 誤差が何 m 以内かの割合を出す距離。分母は結果を返さなかった住所も含む
THRESHOLDS = (5, 10, 30, 50, 100)


def geocode(address):
    url = "https://maps.googleapis.com/maps/api/geocode/json?" + urllib.parse.urlencode(
        {"address": address, "language": "ja", "region": "jp", "key": KEY})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                body = json.load(r)
            if body["status"] in ("OK", "ZERO_RESULTS"):
                return body.get("results") or []
            if body["status"] != "OVER_QUERY_LIMIT":
                raise RuntimeError(body["status"])
        except OSError:
            pass
        time.sleep(2 ** attempt)
    raise RuntimeError(f"failed: {address}")


def distance(lat1, lng1, lat2, lng2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(a))


def city_names():
    c = duckdb.connect()
    c.sql("INSTALL ducklake; LOAD ducklake; INSTALL httpfs; LOAD httpfs")
    c.sql(f"ATTACH 'ducklake:{data}/geocoder/metadata.db' AS geocoder (READ_ONLY)")
    # 政令指定都市の区は市にまとめて比べる (BENCHMARK.md の市区町村の正解率と同じ)
    return {code[:5]: name for code, name in c.sql(
        "SELECT local_government_code, city FROM geocoder.address.cities WHERE city IS NOT NULL").fetchall()}


def evaluate(row, results, names):
    out = {"pattern": row["pattern"], "answered": bool(results), "city_ok": False, "rooftop": False, "d": None}
    if not results:
        return out
    top = results[0]
    loc = top["geometry"]["location"]
    out["d"] = distance(float(row["lat"]), float(row["lng"]), loc["lat"], loc["lng"])
    out["rooftop"] = top["geometry"]["location_type"] == "ROOFTOP"
    want = names.get(row["city_code"])
    got = {c["long_name"] for c in top["address_components"]
           if {"locality", "administrative_area_level_2", "sublocality_level_1"} & set(c["types"])}
    out["city_ok"] = want in got
    return out


def summary(rs, with_city=True):
    n = len(rs)
    ds = [r["d"] for r in rs if r["d"] is not None]
    city = [r for r in rs if r["city_code"] and not r["city_code"].endswith("000")]
    return dict(
        n=n,
        answered=sum(r["answered"] for r in rs) / n,
        city=sum(r["city_ok"] for r in city) / len(city) if with_city and city else None,
        rooftop=sum(r["rooftop"] for r in rs) / n,
        median=statistics.median(ds) if ds else None,
        within={t: sum(d <= t for d in ds) / n for t in THRESHOLDS},
        over1k=sum(d > 1000 for d in ds) / len(ds) if ds else None,
    )


def main():
    rows = [r for r in csv.DictReader(open(os.path.join(here, "golden/truth-forward.csv"))) if r["source"] != "wikidata"]
    names = city_names()
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(lambda r: geocode(r["address"]), rows))
    evals = [dict(evaluate(r, g, names), city_code=r["city_code"], source=r["source"]) for r, g in zip(rows, results)]
    s = summary(evals)
    pct = lambda x: f"{100 * x:.1f}%"
    print(f"計測日 {time.strftime('%Y-%m-%d')}、{s['n']} 件")
    print(f"| Google Geocoding API | {pct(s['answered'])} | {pct(s['city'])} | {pct(s['rooftop'])} | "
          f"{s['median']:.0f}m | {pct(s['within'][100])} | {pct(s['over1k'])} |")
    print("誤差の距離ごと: " + "、".join(f"{t}m 以内 {pct(v)}" for t, v in s["within"].items()))
    print()
    for src in dict.fromkeys(r["source"] for r in rows):
        t = summary([e for e in evals if e["source"] == src], with_city=False)
        print(f"{src}\t{t['n']}\t中央値 {t['median']:.0f}m\t" + " ".join(f"{k}m:{pct(v)}" for k, v in t["within"].items()))
    print()
    for p in dict.fromkeys(r["pattern"] for r in rows):
        t = summary([e for e in evals if e["pattern"] == p], with_city=False)
        print(f"{p}\t{t['n']}\t{100 * t['rooftop']:.0f}% / {t['median']:.0f}m")


if __name__ == "__main__":
    sys.exit(main())
