"""Format public reference inputs without inferring missing cities or ZIPs."""
import re


def fields(index, row):
    street, *cities, tail = row["address"].rsplit(", ", 2)
    match = re.fullmatch(r"([A-Z]{2})(?: (\d{5}(?:-?\d{4})?))?", tail.strip())
    if not street or not match or match[1] != row["state"]:
        raise ValueError("Reference input does not match its state")
    return [index, street, cities[0] if cities else "", match[1], match[2] or ""]
