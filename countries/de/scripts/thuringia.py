"""Join the INSPIRE components in one streaming pass over the state GML."""

import csv
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from tempfile import TemporaryFile

ID = "{http://www.opengis.net/gml/3.2}id"
HREF = "{http://www.w3.org/1999/xlink}href"
MEMBER = "{http://inspire.ec.europa.eu/schemas/base/3.3}member"


def convert(source, target: Path):
    names = {}
    missing = 0
    count = 0
    with TemporaryFile(mode="w+", dir=target.parent, newline="") as pending:
        write = csv.writer(pending).writerow
        events = ET.iterparse(source, events=("start", "end"))
        _, root = next(events)
        for event, member in events:
            if event != "end" or member.tag != MEMBER:
                continue
            item = member[0]
            kind = item.tag.split("}")[-1]
            if kind in ("AdminUnitName", "ThoroughfareName"):
                names[item.attrib[ID]] = item.findtext(".//{*}text")
            elif kind == "Address":
                count += 1
                links = [
                    e.attrib[HREF].split("#")[-1] for e in item.findall("{*}component")
                ]
                municipality = next(
                    (x for x in links if re.fullmatch("AdminUnitName_[0-9]{8}", x)),
                    None,
                )
                street = next(
                    (x for x in links if x.startswith("ThoroughfareName_")), None
                )
                point = item.find(".//{*}Point")
                if point is None:
                    missing += 1
                    root.clear()
                    continue
                if not point.attrib["srsName"].endswith("/25832"):
                    raise ValueError("Unexpected CRS")
                number = "".join(
                    e.findtext("{*}designator") or ""
                    for e in item.findall(".//{*}LocatorDesignator")
                )
                spec = item.find(".//{*}specification").attrib[HREF].split("/")[-1]
                quality = {"building": "A", "parcel": "B"}.get(spec, "P")
                write(
                    [
                        item.attrib[ID],
                        quality,
                        municipality,
                        street,
                        number,
                        *point.findtext("{*}pos").split(),
                    ]
                )
            root.clear()
        pending.seek(0)
        with target.open("w", newline="") as dest:
            emit = csv.writer(dest, delimiter=";").writerow
            emit(["oid", "quality", "city", "street", "house", "x", "y"])
            for oid, q, city, road, number, x, y in csv.reader(pending):
                if not names.get(city) or not names.get(road) or not number:
                    missing += 1
                    continue
                emit([oid, q, names[city], names[road], number, x, y])
        print("TH records, names, unresolved", count, len(names), missing, flush=True)
