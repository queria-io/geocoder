"""Run Addok with the Italian municipality directory on an isolated socket."""
import csv,json,sys,tempfile,subprocess,os,time
from pathlib import Path
panel=sys.argv[1]
preserve = "--keep-slash" in sys.argv
adapted = "--italian" in sys.argv or preserve
if adapted and panel!="entrance_control":
    raise ValueError("The Italian adapter requires the two-city control")
rows=json.load(open('.cache/'+panel+'.json'))
with tempfile.TemporaryDirectory() as tmp:
    sock=tmp+'/redis.sock'
    os.environ.update(REDIS_SOCKET=sock,ADDOK_LOG_DIR=tmp,ADDOK_BATCH_WORKERS='2')
    redis=subprocess.Popen(['redis-server','--port','0','--unixsocket',sock,'--save','','--dir',tmp])
    try:
        for _ in range(100):
            if Path(sock).exists(): break
            time.sleep(.05)
        with open(tmp+'/it.ndjson','w') as f:
            for r in csv.DictReader(open('.cache/cities.csv')):
                print(json.dumps(dict(type='municipality',citycode=r['code'],city=r['city'],name=r['city'],context=r['province'],lat=float(r['lat']),lon=float(r['lon']),importance=.5)),file=f)
            if panel=="entrance_control":
                with open('.cache/entrance-streets.ndjson') as streets:
                    if preserve:
                        from addok_it import encode
                        for line in streets:
                            doc=json.loads(line)
                            numbers=doc["housenumbers"]
                            doc["housenumbers"]={encode(k,True):v for k,v in numbers.items()}
                            if len(numbers)!=len(doc["housenumbers"]):
                                raise ValueError("Civic encoding collision")
                            print(json.dumps(doc),file=f)
                    else:
                        f.writelines(streets)
        for cmd in [['batch',tmp+'/it.ndjson'],['ngrams']]:
            subprocess.run(['addok',*cmd],check=True)
        from addok.config import config
        config.load()
        from addok.core import search
        if adapted:
            from addok_it import number_first,mark_civic
            config.PROCESSORS = config.PROCESSORS + type(config.PROCESSORS)([mark_civic])
        for r in rows:
            r["answers"]=[]
            query = number_first(r["address"],preserve) if adapted else r["address"]
            for x in search(query,limit=5):
                level = "address" if x.type=="housenumber" else x.type
                r["answers"].append(dict(latitude=float(x.lat),longitude=float(x.lon),
                                         codes=dict(municipality=x.citycode),
                                         coordinates_level=level,match_level=level))
        prefix = 'addok-slash-' if preserve else 'addok-it-' if adapted else 'addok-'
        Path('.cache/'+prefix+panel+'.json').write_text(json.dumps(rows))
    finally:
        redis.terminate()
        redis.wait()
