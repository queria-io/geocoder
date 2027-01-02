"""Project regional and municipal releases. Keep only civic fields."""
from pathlib import Path
from sources import cache,digest
import csv,subprocess,zipfile,json,shutil

def convert():
    tmp=cache/'ferrara.tmp.csv'
    tmp.unlink(missing_ok=True)
    subprocess.run(['ogr2ogr','-f','CSV','-lco','GEOMETRY=AS_XY','-t_srs','EPSG:4326',
                    '-select','ID_CIV,NUMERO,ESPONENTE,VIA_NOME_U',str(tmp),
                    '/vsizip/'+str((cache/'ferrara.zip').resolve())],check=True)
    tmp.replace(cache/'ferrara.csv')
    tmp=cache/'verona.tmp.csv'
    tmp.unlink(missing_ok=True)
    subprocess.run(['ogr2ogr','-f','CSV','-lco','GEOMETRY=AS_XY',
                    '-select','ID_OGGETTO,NUM_CIV,ESP,NOME_VIA',str(tmp),
                    '/vsizip/'+str((cache/'verona.zip').resolve())],check=True)
    tmp.replace(cache/'verona.csv')
    tus=cache/'tus.zip'
    sic=cache/'sic.zip'
    target=cache/'tuscany.csv'
    if not target.exists() or not (cache/'tuscany.sha').exists() or (cache/'tuscany.sha').read_text()!=digest(tus):
        with zipfile.ZipFile(tus) as z, (cache/'iter.zip').open('wb') as out:
            with z.open(z.namelist()[0]) as src:shutil.copyfileobj(src,out,1024*1024)
        # Use GDAL's transformation of the actual point geometry.
        tmp=cache/'tuscany.tmp.csv'
        tmp.unlink(missing_ok=True)
        subprocess.run(['ogr2ogr','-f','CSV','-lco','GEOMETRY=AS_XY','-t_srs','EPSG:4326','-oo','ENCODING=CP1252','-select','pk_uid,cod_civ,cod_istat,indirizzo,civico,esponente,colore,origine',str(tmp),'/vsizip/'+str((cache/'iter.zip').resolve())+'/iternet/shp/civici.shp'],check=True)
        tmp.replace(target)
        (cache/'tuscany.sha').write_text(digest(tus))
    target=cache/'sicily.csv'
    if target.exists() and (cache/'sicily.sha').exists() and (cache/'sicily.sha').read_text()==digest(sic):return
    with zipfile.ZipFile(sic) as z, (cache/'sicily.tmp').open('w') as f:
        out=csv.writer(f)
        out.writerow(['code','feature','street','num','suffix','kind','lon','lat'])
        for file in sorted(z.namelist()):
            code=file.split('_')[1].zfill(6)
            with z.open(file) as src:
                for i,line in enumerate(src,1):
                    if b'"properties"' not in line:continue
                    data=json.loads(line.rstrip().removesuffix(b','))
                    p=data['properties']
                    if not data['geometry']:continue
                    x,y=data['geometry']['coordinates'][:2]
                    out.writerow([code,i,p.get('toponimo_strada',p.get('toponimo_v')),p['civico'],str(p['esponente'] or '').strip(),p['tipo_civico'],x,y])
    (cache/'sicily.tmp').replace(target)
    (cache/'sicily.sha').write_text(digest(sic))
if __name__=='__main__':convert()
