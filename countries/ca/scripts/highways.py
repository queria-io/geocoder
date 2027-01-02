"""Build the combined Manitoba survey and highway projection."""
from pathlib import Path
import sys
from survey import stage

root=Path(sys.argv[1]).resolve()
db=stage(root)
for name in ["mun","dls"]:
    db.read_parquet(str(root/f"openmb/{name}.parquet")).create_view(name)
db.read_parquet(str(root/"nrn/MB.parquet")).create_view("roads")
for model in ["survey","highways"]:
    db.execute(Path(f"models/{model}.sql").read_text())
