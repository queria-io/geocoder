"""Keep whole municipalities together. Do not export access records."""
import sys,json,hashlib,unicodedata,collections
sys.path.insert(0,'scripts')
from data import boundaries,Transformer,shapely,duckdb
from sources import cache,truth,digest,extension

def fold(s):
    return ''.join(c for c in unicodedata.normalize('NFD',s or '').lower() if c.isalnum())
def save(name,data):
    # Reject non-point quality only after counting duplicate labels.
    if data and "_quality" in data[0]:
        data=[r for r in data if r.pop("_quality") == "puntuale"]
    if "--audit" in sys.argv:
        print(name, len(data))
        return
    path=cache/(name+'.json')
    path.write_text(json.dumps(data,sort_keys=True,ensure_ascii=False))
    print(name,len(data),digest(path))
cities=[r for r in boundaries() if r[3]==1]
tree=shapely.STRtree([r[-1] for r in cities])
transform=Transformer.from_crs(32632,4326,always_xy=True).transform
seen=set()
groups=collections.defaultdict(list)
extra = "--extension" in sys.argv
previous = set()
old_keys = set()
repeat = collections.defaultdict(list)

def held_out(code):
    return int(hashlib.sha256(('it-42/'+code).encode()).hexdigest(),16)%5 == 0

for page in [*truth, *(extension if extra else {})]:
    for f in json.loads((cache/page).read_bytes())['features']:
        p=f['properties']
        if p['modo_prod']!='rilievo speditivo - ortofoto':continue
        assert p['uuid'] and p['uuid'] not in seen
        seen.add(p['uuid'])
        x,y=f['geometry']['coordinates']
        hit=tree.query(shapely.Point(x,y),predicate='within')
        if len(hit)!=1: continue
        code,name,province,_,geom=cities[hit[0]]
        if extra and page in truth:
            previous.add(code)
        if fold(name)!=fold(p['tp_str_loc']):continue
        if not p['tp_str_nom'] or not str(p['civico_num'] or '').isdigit() or int(p['civico_num'])==0:continue
        suffix=str(p['civico_sub'] or '').strip()
        civic=str(p['civico_num'])+('/'+suffix if suffix else '')
        lon,lat=transform(x,y)
        key = code, fold(p['tp_str_nom']), fold(civic)
        if extra and page in truth:
            old_keys.add(key)
            continue
        if extra and (key in old_keys or (code in previous and held_out(code))):
            continue
        target = repeat if code in previous else groups
        target[code,fold(p['tp_str_nom']),civic].append(dict(_quality=p["acc_pc_geo"],address=f"{p['tp_str_nom']} {civic}, {p['tp_str_loc']} {province}",code=code,lat=lat,lon=lon,kind='suffix' if suffix else 'simple',source='bdtre',scale=p['sc_acq']))
print('ortho',len(seen))
for check in (False,True):
    name = 'check' if check else 'dev'
    save('extra-'+name if extra else name,[v[0] for (code,_,_),v in sorted(groups.items()) if len(v)==1 and held_out(code)==check])
if "--audit" in sys.argv:
    sys.exit()
if extra:
    save("extra-repeat-dev", [v[0] for _,v in sorted(repeat.items()) if len(v)==1])
    sys.exit()
db=duckdb.connect(config={'memory_limit':'2GB'})
def panel(q):
    cur=db.execute(q)
    return [dict(zip([c[0] for c in cur.description],row)) for row in cur.fetchall()]
save('matching',panel("""select concat(street,' ',num,if(suffix is null,'','/'||ltrim(suffix,'/')),', ',city) address,id as input_id,code,lat,lon,source,if(suffix is null,'simple','suffix') kind
from '.cache/points.parquet' join (select code,city from '.cache/cities.parquet') using(code)
where source not in ('verona','ferrara') and street is not null and num!='0' qualify row_number() over(partition by source order by md5(id))<=2500 order by source, address"""))
save('municipal',panel("""select city||' '||province address,code,lat,lon,'istat' as source,region::varchar as kind from '.cache/cities.parquet' order by code"""))
variants=[]
for r in json.loads((cache/'matching.json').read_text()):
    address=r['address']
    a,b=address.rsplit(', ',1)
    for k,q in [('unit',a+' interno 4, '+b),('order',b+', '+a),('lower',address.lower()),('abbreviation',address.replace('PIAZZA ','P.ZZA ').replace('VIALE ','V.LE '))]:
        if q!=address:variants.append({**r,'kind':k,'address':q})
save('practical',variants)
