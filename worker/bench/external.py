# 正引きのベンチマークの住所 (bench/golden/truth-forward.csv のうち Wikidata 以外の 1,420 件) を外部のジオコーダーに入力し、
# 誤差を BENCHMARK.md と同じ指標と、距離ごとの割合で出す。返された座標はファイルに書かず、集計した値だけを出力する。
# 使い方: uv run --with 'duckdb>=1.4,<2' python worker/bench/external.py gsi|csis|mapbox
#   gsi: 国土地理院の住所検索 (msearch.gsi.go.jp)。csis: 東京大学 CSIS のシンプルジオコーディング
#   mapbox: Mapbox Geocoding API v6 (環境変数 MAPBOX_ACCESS_TOKEN、country=jp・language=ja)
import csv, json, math, os, statistics, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

here = os.path.dirname(os.path.abspath(__file__))
THRESHOLDS = (5, 10, 30, 50, 100)
UA = {"User-Agent": "geocoder-benchmark"}


def get(url):
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                return r.read()
        except OSError:
            time.sleep(2 ** attempt)
    raise RuntimeError(f"failed: {url}")


def gsi(address):
    fs = json.loads(get("https://msearch.gsi.go.jp/address-search/AddressSearch?" + urllib.parse.urlencode({"q": address})))
    if not fs:
        return None
    lng, lat = fs[0]["geometry"]["coordinates"]
    return lat, lng, fs[0]["properties"]["title"]


def csis(address):
    root = ET.fromstring(get("https://geocode.csis.u-tokyo.ac.jp/cgi-bin/simple_geocode.cgi?"
                             + urllib.parse.urlencode({"addr": address, "charset": "UTF8"})))
    c = root.find("candidate")
    # iConf 0 は都道府県も読めなかったもの。座標は日本の中心なので無回答として数える
    if c is None or root.findtext("iConf") == "0":
        return None
    return float(c.findtext("latitude")), float(c.findtext("longitude")), c.findtext("address").replace("/", "")


def mapbox(address):
    body = json.loads(get("https://api.mapbox.com/search/geocode/v6/forward?" + urllib.parse.urlencode(
        {"q": address, "country": "jp", "language": "ja", "limit": 1, "access_token": os.environ["MAPBOX_ACCESS_TOKEN"]})))
    if not body.get("features"):
        return None
    f = body["features"][0]
    lng, lat = f["geometry"]["coordinates"]
    return lat, lng, f["properties"].get("full_address") or ""


def distance(lat1, lng1, lat2, lng2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(a))


def city_names():
    import duckdb
    c = duckdb.connect()
    c.sql("INSTALL ducklake; LOAD ducklake; INSTALL httpfs; LOAD httpfs")
    c.sql("ATTACH 'ducklake:https://data.queria.io/datasets/queria/geocoder/metadata.db' AS geocoder (READ_ONLY)")
    return {code[:5]: name for code, name in c.sql(
        "SELECT local_government_code, city FROM geocoder.address.cities WHERE city IS NOT NULL").fetchall()}


def evaluate(row, got, names):
    out = {"pattern": row["pattern"], "source": row["source"], "city_code": row["city_code"], "d": None, "city_ok": False}
    if got:
        lat, lng, label = got
        out["d"] = distance(float(row["lat"]), float(row["lng"]), lat, lng)
        out["city_ok"] = bool(names.get(row["city_code"])) and names[row["city_code"]] in label
    return out


def summary(rs):
    n = len(rs)
    ds = [r["d"] for r in rs if r["d"] is not None]
    city = [r for r in rs if r["city_code"] and not r["city_code"].endswith("000")]
    return dict(n=n, answered=len(ds) / n, city=sum(r["city_ok"] for r in city) / len(city),
                median=statistics.median(ds) if ds else float("nan"),
                within={t: sum(d <= t for d in ds) / n for t in THRESHOLDS},
                over1k=sum(d > 1000 for d in ds) / len(ds) if ds else float("nan"))


def main(name):
    fn = {"gsi": gsi, "csis": csis, "mapbox": mapbox}[name]
    rows = [r for r in csv.DictReader(open(os.path.join(here, "golden/truth-forward.csv"))) if r["source"] != "wikidata"]
    names = city_names()
    with ThreadPoolExecutor(4) as pool:
        got = list(pool.map(lambda r: fn(r["address"]), rows))
    evals = [evaluate(r, g, names) for r, g in zip(rows, got)]
    pct = lambda x: f"{100 * x:.1f}%"
    s = summary(evals)
    print(f"{name} 計測日 {time.strftime('%Y-%m-%d')}、{s['n']} 件")
    print(f"| {name} | {pct(s['answered'])} | {pct(s['city'])} | - | {s['median']:.0f}m | {pct(s['within'][100])} | {pct(s['over1k'])} |")
    print("誤差の距離ごと: " + "、".join(f"{t}m 以内 {pct(v)}" for t, v in s["within"].items()))
    for key in ("source", "pattern"):
        print()
        for k in dict.fromkeys(e[key] for e in evals):
            t = summary([e for e in evals if e[key] == k])
            print(f"{k}\t{t['n']}\t{t['median']:.0f}m\t" + " ".join(f"{x}m:{pct(v)}" for x, v in t["within"].items()))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
