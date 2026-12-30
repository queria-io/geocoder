"""Provide alternative city and number keys without changing the underlying point."""

import csv
import hashlib
import io
import zipfile

from download import get


def zip_cities():
    path = get(
        "zbp23totals.zip",
        "https://www2.census.gov/programs-surveys/cbp/datasets/2023/zbp23totals.zip",
    )
    if (
        hashlib.sha256(path.read_bytes()).hexdigest()
        != "109c181205bef49a972935fa059d8b067754cb4a0c2fceff7280b4b3c665e6e8"
    ):
        raise ValueError("Review ZIP Code Business Patterns release")
    with zipfile.ZipFile(path) as z, z.open("zbp23totals.txt") as data:
        rows = csv.DictReader(io.TextIOWrapper(data, encoding="latin-1"))
        return [
            (r["stabbr"], r["zip"], r["city"].strip().upper())
            for r in rows
            if r["city"].strip()
        ]


def city_pairs(state):
    return [(z, name) for st, z, name in zip_cities() if st == state]


def augment(db, pairs):
    db.execute("create temp table names(zip varchar, name varchar)")
    if pairs:
        db.executemany("insert into names values (?,?)", pairs)
    db.execute("""
      create temp table sites as
      select p.* replace (
        coalesce(p.postal, n.hint) as postal,
        case when n.hint is not null and p.postal is null
             then p.provider || ' + U.S. Census Bureau ZBP 2023 (ZIP city hint)'
             else p.provider end as provider
      )
      from points p left join (
        select zip, min(name) hint from names group by zip
        having count(distinct name)=1
      ) n on n.zip=p.zip and upper(p.city) is distinct from n.hint
      where starts_with(p.id,'LOCAL:')
    """)
    # Accept a missing compass suffix only if the unsuffixed key has one
    # possible center and no original number already uses it.
    db.execute("""
      create temp view augmented as
      select * from points where not starts_with(id,'LOCAL:')
      union all select * from sites
      union all
      select a.* exclude (base) replace (
          base as house,
          a.provider || ' (directional suffix omitted)' as provider
      ) from (
        select *,left(house,-1) as base from sites
        where placement='Parcel center' and regexp_full_match(house,'[0-9]+[NSEW]')
      ) a anti join points p on p.house=a.base and p.street=a.street and p.zip=a.zip
      qualify count(*) over(partition by base,street,zip)=1
    """)


if __name__ == "__main__":
    from download import root

    with (root / "zbp-cities.csv").open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["st", "zip", "city"])
        writer.writerows(zip_cities())
