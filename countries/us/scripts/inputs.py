import argparse
from download import get, states, root

base = "https://www2.census.gov/"
tiger = base + "geo/tiger/TIGER2026/"
gaz = base + "geo/docs/maps-data/data/gazetteer/2025_Gazetteer/2025_Gaz_"
pop = base + "programs-surveys/popest/"
sources = {
    "gaz.zip": gaz + "place_national.zip",
    "subdivisions.zip": gaz + "cousubs_national.zip",
    "zcta.zip": gaz + "zcta_national.zip",
    "counties.zip": tiger + "COUNTY/tl_2026_us_county.zip",
    "prblock.zip": base + "geo/tiger/TIGER2025/TABBLOCK20/tl_2025_72_tabblock20.zip",
    "pop.csv": pop + "datasets/2020-2025/counties/totals/co-est2025-alldata.csv",
    "hu.xlsx": pop + "tables/2020-2025/housing/totals/CO-EST2025-HU.xlsx",
    "TXT.zip": "https://data.transportation.gov/download/fc2s-wawr/application%2Fx-zip-compressed",
}
if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--places", action="store_true")
    args.add_argument("counties", nargs="*")
    opts = args.parse_args()
    for key, url in sources.items():
        if key == "TXT.zip" and (root / "complete").exists():
            continue
        get(key, url)
    for code in opts.counties:
        if len(code) != 5 or not code.isdigit():
            raise ValueError("Expected county GEOID")
        get(code + ".zip", tiger + f"ADDRFEAT/tl_2026_{code}_addrfeat.zip")
    if opts.places:
        for state in states():
            get("place_" + state + ".zip", tiger + f"PLACE/tl_2026_{state}_place.zip")
