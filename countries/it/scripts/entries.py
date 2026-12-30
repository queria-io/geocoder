"""Build SDB input rows from the public extracts only."""
import json,os,re,unicodedata,collections,math
import duckdb
from pyproj import Transformer

def norm(s):
    s=''.join(c for c in unicodedata.normalize('NFD',s.lower()) if not unicodedata.combining(c))
    return ' '.join(re.findall('[a-z0-9]+',s))
db=duckdb.connect(config={'memory_limit':'3GB','threads':3})
db.execute("create view cities as from '.cache/cities.parquet'")
db.execute("create view points as from '.cache/points.parquet'")
db.execute("create view loc as from '.cache/localita.parquet'")
pilot=os.getenv('PILOT')
omit=os.getenv('OMIT')
cities={c:(name,p,r,x,y) for c,name,p,r,x,y in db.sql('from cities').fetchall() if not pilot or r in (1,8)}
out=open('.cache/rows.tsv','w')
def emit(k,row):
    print(k,json.dumps(row,ensure_ascii=False,separators=(',',':')),sep='\t',file=out)
def record(level,code,source,id,x,y,street='',number='',cap=None):
    city,province,region,_,_=cities[code]
    return [level,code,city,province,region,source,str(id),round(x,7),round(y,7),street,number,cap]
def aliases(name):
    return sorted(set(norm(n) for n in [name,*name.split('/')]))
for c,(city,p,r,x,y) in cities.items():
    row=record('municipality',c,'istat',c,x,y)
    for n in aliases(city):emit('c:'+n,row)
def points():
    q=db.execute('select * from points order by code,street,id')
    while rows:=q.fetchmany(8192):yield from rows
def street(rows):
    x=sum(a[7] for a in rows)/len(rows)
    y=sum(a[8] for a in rows)/len(rows)
    row=min(rows,key=lambda a:((a[7]-x)*.72)**2+(a[8]-y)**2).copy()
    row[0]='street'
    row[10]=''
    row[11]=None
    emit('s:'+row[1]+':'+norm(row[9]),row)
import itertools
for (code,name),items in itertools.groupby(points(),lambda r:(r[2],r[3])):
    if code not in cities or str(cities[code][2])==omit or not name:continue
    rows=[]
    for source,id,c,st,num,suffix,cap,x,y in items:
        if not num or num=='0':continue
        number=num+('/'+suffix if suffix else '')
        row=record('address',c,source,id,x,y,st,number,cap)
        rows.append(row)
        emit('a:'+c+':'+norm(st)+' '+norm(number).replace(' ',''),row)
    if rows:street(rows)
out.close()
db.execute("""copy (select k,v from read_csv('.cache/rows.tsv',columns={'k':'VARCHAR','v':'VARCHAR'},header=false,delim='\t',quote='',escape='') order by k,v) to '.cache/entries.parquet' (format parquet)""")
print(db.sql("select count(*),count(distinct k) from '.cache/entries.parquet'").fetchall())
