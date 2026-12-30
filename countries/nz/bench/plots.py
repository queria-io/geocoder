"""Build a private parcel reference. Never load register data here."""
import json, re, hashlib, unicodedata, glob, collections
from pathlib import Path
from shapely.geometry import Polygon
from pyproj import Transformer
assert Path('st.ready').exists()
transform=Transformer.from_crs(2193,4326,always_xy=True)
groups=collections.defaultdict(list)
seen=set()
for f in sorted(glob.glob('st-*.geo')):
    for r in json.load(open(f))['features']:
        a=r['attributes']
        oid=a['OBJECTID']
        assert oid not in seen
        seen.add(oid)
        text=(a['ADDRESS'] or '').strip()
        if not re.match(r'^\d',text) or not re.search('[A-Za-z]',text):continue
        rings=(r.get('geometry') or {}).get('rings',[])
        if len(rings)!=1:continue
        p=Polygon(rings[0])
        if not p.is_valid or not p.contains(p.centroid):continue
        lon,lat=transform.transform(p.centroid.x,p.centroid.y)
        compact=re.sub('[^a-z0-9]','',unicodedata.normalize('NFD',text.lower()))
        groups[compact].append((p,dict(id=oid,address=text,lat=lat,lon=lon,
          area='South Taranaki District',kind='small' if p.area<1000 else 'medium' if p.area<10000 else 'large',source='STDC')))
assert len(seen)==json.load(open('st.count'))['count']
parts={'dev':[],'check':[]}
for k,v in sorted(groups.items()):
    if len(v)!=1:continue
    polygon,row=v[0]
    # A projected 2 km block is the split unit. Exclude cross-block sites.
    a,b,c,d=[int(z//2000) for z in polygon.bounds]
    if (a,b)!=(c,d):continue
    h=hashlib.sha256(f'nz20261230:{a}:{b}'.encode()).digest()
    parts['check' if h[0]<51 else 'dev'].append(row)
for k,v in parts.items():
    raw=json.dumps(sorted(v,key=lambda x:x['id']),ensure_ascii=False).encode()
    Path(k+'.json').write_bytes(raw)
    print(k,len(v),hashlib.sha256(raw).hexdigest())
