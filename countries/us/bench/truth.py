"""Only surveyed facility centers and entrances. Never use facility contact files."""

import sys, csv, io, json, zipfile, re, hashlib

sys.path.insert(0, "scripts")
from download import get, root, states


def split(identity):
    return (
        "check"
        if int(hashlib.sha256(identity.encode()).hexdigest(), 16) % 5 == 0
        else "dev"
    )


def run():
    with (root / "independent.jsonl").open("w") as out:
        for st in states().values():
            path = get(
                f"frs_{st}.zip",
                f"https://ordsext.epa.gov/FLA/www3/state_files/state_combined_{st.lower()}.zip",
            )
            count = 0
            with zipfile.ZipFile(path) as z:
                with z.open(st + "_FACILITY_FILE.CSV") as f:
                    for r in csv.DictReader(io.TextIOWrapper(f, encoding="latin1")):
                        method = r["COLLECT_DESC"] or ""
                        if not (
                            method.startswith("GPS")
                            or method == "CLASSICAL SURVEYING TECHNIQUES"
                        ):
                            continue
                        if r["CONVEYOR"] in ("FRS-GEOCODE", "COMMERCIAL VENDOR") or r[
                            "REF_POINT_DESC"
                        ] not in (
                            "CENTER OF A FACILITY OR STATION",
                            "ENTRANCE POINT OF A FACILITY OR STATION",
                            "PLANT ENTRANCE (GENERAL)",
                            "CENTER OF FACILITY",
                            "FACILITY CENTROID",
                        ):
                            continue
                        street = r["LOCATION_ADDRESS"]
                        if not all(
                            [street, r["LATITUDE83"], r["LONGITUDE83"], r["CITY_NAME"]]
                        ):
                            continue
                        ident = r["REGISTRY_ID"]
                        pattern = (
                            "route"
                            if re.search(r"\b(HWY|HIGHWAY|ROUTE|US|FM)\b", street)
                            else ("number" if re.match(r"\d+ ", street) else "other")
                        )
                        out.write(
                            json.dumps(
                                dict(
                                    id=ident,
                                    split=split(ident),
                                    state=st,
                                    county=r["FIPS_CODE"],
                                    pattern=pattern,
                                    method=method,
                                    address=f"{street}, {r['CITY_NAME']}, {st} {r['POSTAL_CODE']}",
                                    lat=float(r["LATITUDE83"]),
                                    lng=float(r["LONGITUDE83"]),
                                )
                            )
                            + "\n"
                        )
                        count += 1
            print(st, count, flush=True)


if __name__ == "__main__":
    run()
