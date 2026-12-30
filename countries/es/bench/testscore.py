from score import score

a = dict(latitude=40, longitude=-3, ine_mun="00001")
b = dict(
    latitude=40,
    longitude=-3,
    codes=dict(ine_mun="00001"),
    coordinates_level="portal",
    match_level="number",
)
r = score(
    [(a, []), (a, [dict(b, latitude=42, codes=dict(ine_mun="11111")), b]), (a, [b])]
)
assert r["response"] == 2 / 3 and r["within100"] == dict(all=1 / 3, answered=0.5)
assert r["top3"]["all"] == 2 / 3 and r["over1000"]["all"] == 1 / 3
assert score([(a, [])])["median"] is None
