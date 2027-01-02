from independent import split

rows = [
    dict(id=str(i), parcel=str(i), building=str(i), address_group=str(i))
    for i in range(50)
]
rows[1]["parcel"] = "0"
rows[2]["building"] = "1"
rows[3]["address_group"] = "2"
a = split(rows)
assert a == split(rows[::-1]) and all(a.values())
assert any(all(r in group for r in rows[:4]) for group in a.values())
try:
    split(rows + rows[:1])
except ValueError:
    pass
else:
    raise AssertionError("Duplicate record accepted")
