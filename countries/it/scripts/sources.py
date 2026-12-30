"""Cache verified public files. Keep reference pages opt-in and separate."""
import hashlib, json, shutil, sys, time, urllib.request, urllib.error
from pathlib import Path

cache = Path(".cache")
cache.mkdir(exist_ok=True)
lombardy = json.loads(Path("lombardy.json").read_text())
sources = {
    "trento.geojson":"https://gis.comune.trento.it/dbexport?db=base&sc=toponomastica&ly=civici_web&fr=geojson",
    "messina.csv":"https://dati.comune.messina.it/dataset/08f64302-54e3-4d77-be2b-e9f2abaa1194/resource/fce8cc08-6654-4c00-bf94-e3157d5da534/download/indirizzario.csv",
    "reggio.csv":"https://geoserver.comune.re.it/geoserver/geo_re/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=geo_re:SIT_CIVICI&outputFormat=shape-zip&srsName=EPSG:4326",
    "genova.csv":"https://dati.comune.genova.it/dataset/5c2ec9cd-834c-45b2-a465-10a55bb75289/resource/2961ec3d-e8a3-42ef-b5d8-bd6e83e692ee/download/stradario_cittadino.csv",
    "padova.zip":"https://dati.veneto.it/sites/default/files/metadata_updfile/civici_padova.zip",
    "rn-geo":"https://opendata.arcgis.com/api/v3/datasets/06ca39f6c4384868b0db882b49d58a47_0/downloads/data?format=geojson&spatialRefId=4326&where=1%3D1",
    "parma.zip":"https://opendata.comune.parma.it/sites/default/files/Numeri_civici_PARMA_2025_RDN2008%20%28SHP%29.zip",
    "palermo.csv":"https://opendata.comune.palermo.it/ws.php?id=2850&fmt=csv",
    "uvs.csv":"https://servizisit.unionevallesavio.it/geoserverckan/Unione_Valle_Savio/OD_OD_UVS_CIVICI_VG_SDO_preview/wfs?service=WFS&version=1.3.0&request=GetFeature&typename=Unione_Valle_Savio_public:OD_OD_UVS_CIVICI_VG_SDO_preview&outputformat=shape-zip",
    "faentina.csv":"https://apps.romagnafaentina.it/geoserver-next/Unione_Romagna_Faentina_public/ACI_Numeri_civici_preview/wfs?service=WFS&version=1.3.0&request=GetFeature&typename=Unione_Romagna_Faentina_public:ACI_Numeri_civici_preview&outputformat=shape-zip",

    "k2xa-yjg3.csv": "https://www.dati.lombardia.it/resource/k2xa-yjg3.csv?$limit=50000&$order=:id",
    **{f"lodi{i}": f"https://www.dati.lombardia.it/resource/8vuy-6e5d.csv?$limit=50000&$offset={i}&$order=:id"
       for i in (0,50000)},
    **{f"valle{i}": f"https://www.dati.lombardia.it/resource/kakt-jtas.csv?$limit=50000&$offset={i}&$order=:id"
       for i in (0,50000)},
    **{view+".csv": f"https://www.dati.lombardia.it/resource/{view}.csv?$limit=50000&$order=:id"
       for view in lombardy},
    "ferrara.zip":"https://sit.comune.fe.it/geoserverckan/Ferrara/OPENDATA_CIVICI_preview/wfs?service=WFS&version=1.3.0&request=GetFeature&typename=Ferrara:OPENDATA_CIVICI_preview&outputformat=shape-zip",
    "verona.zip":"https://dati.veneto.it/sites/default/files/metadata_updfile/numerazione_civica_23_aprile_26.zip",
    "sard.zip":"https://www.istat.it/wp-content/uploads/2024/09/Codici-statistici-e-denominazioni-delle-unita-amministrative-della-Sardegna.zip",
    "tus.zip":"https://www502.regione.toscana.it/geoscopio/download/grafo_stradale/iternet.zip",
    "sic.zip":"https://dati.regione.sicilia.it/dataset/2049b673-dd05-497a-884f-2048b1f99502/resource/dc1cfe2f-199b-48e5-aa5d-c0f7f3cf2f7e/download/numeri_civici_ctn2000.zip",
    "lim":"https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/2026/Limiti01012026_g.zip",
    "loc":"https://www.istat.it/storage/cartografia/basi_territoriali/2021/LocalitaPuntuali_21.zip",
    "bcsv":"https://opendata.comune.bologna.it/api/explore/v2.1/catalog/datasets/rifter_civici_pt/exports/csv",
    **{f"fvg{i}":f"https://www.dati.friuliveneziagiulia.it/resource/fcre-uegn.csv?$limit=50000&$offset={i}&$order=id" for i in range(0,400000,50000)}
}
truth = {f"pi{i}":f"https://geoservices.csi.it/ms/wfs/taims/rp-01/taimswfs/bdtre_viab?service=WFS&version=2.0.0&request=GetFeature&typeNames=acc_pc&count=1000&startIndex={i}&outputFormat=geojson" for i in range(0,50000,1000)}

# Pin the follow-up separately to preserve the original split and its lock.
extension = {f"pi{i}":truth["pi0"].replace("startIndex=0&",f"startIndex={i}&")
             for i in range(50000,108000,1000)}

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()

def fetch(key,url,expected):
    dest = cache/key
    if not dest.exists():
        stop = cache/("stop-"+urllib.parse.urlsplit(url).hostname)
        if stop.exists() or shutil.disk_usage(cache).free < 6_000_000_000:
            raise RuntimeError("Access suspended or insufficient disk")
        time.sleep(1.1)
        tmp = dest.with_suffix(".part")
        try:
            with urllib.request.urlopen(url,timeout=180) as r, tmp.open("wb") as out:
                shutil.copyfileobj(r,out)
        except urllib.error.HTTPError as e:
            if e.code in (403,429): stop.touch()
            raise
        if key=="trento.geojson":
            from entrances import unpack_trento
            unpack_trento(tmp)
        if key=="reggio.csv":
            from registers import project_reggio
            project_reggio(tmp)
        if key in ("uvs.csv","faentina.csv"):
            from romagna import project
            project(Path(key).stem,tmp)
        if expected and digest(tmp)!=expected:
            raise ValueError(f"Snapshot changed for {key}. Review before updating lock.")
        tmp.replace(dest)
    actual=digest(dest)
    if expected and actual!=expected: raise ValueError(key)
    return actual

if __name__=="__main__":
    ref="--reference" in sys.argv
    lock=Path("reference.json" if ref else "sources.json")
    files=truth if ref else sources
    if "--extension" in sys.argv:
        lock,files=Path("extension.json"),extension
    review="--review" in sys.argv
    hashes={} if review else json.loads(lock.read_text())
    result={k:fetch(k,url,None if review else hashes[k]) for k,url in files.items()}
    if review: (cache/lock.name).write_text(json.dumps(result,indent=2)+"\n")
