"""Probe and verify objects only in geocoder-work/it. Requires boto3."""
import hashlib, os, sys, uuid
from pathlib import Path

def main():
    names=('R2_ENDPOINT','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY')
    if not all(os.getenv(name) for name in names):
        raise SystemExit('Work bucket variables missing')
    import boto3
    endpoint,key,secret=[os.environ[n] for n in names]
    s3=boto3.client('s3',region_name='auto',endpoint_url=endpoint,aws_access_key_id=key,aws_secret_access_key=secret)
    bucket='geocoder-work'
    probe='it/probe/'+uuid.uuid4().hex
    s3.put_object(Bucket=bucket,Key=probe,Body=b'it')
    try:
        if s3.get_object(Bucket=bucket,Key=probe)['Body'].read()!=b'it':raise ValueError('Probe mismatch')
    finally:
        s3.delete_object(Bucket=bucket,Key=probe)
    if s3.list_objects_v2(Bucket=bucket,Prefix=probe)['KeyCount']:raise ValueError('Delete failed')
    if '--save' not in sys.argv:return
    from sources import cache,sources,digest
    paths=[cache/k for k in sources]+[cache/(k+'.parquet') for k in ('cities','points','localita')]+sorted((cache/'index').rglob('*'))
    for path in paths:
        if not path.is_file():continue
        sha=digest(path)
        name='it/sha256/'+sha+'/'+str(path.relative_to(cache))
        if not s3.list_objects_v2(Bucket=bucket,Prefix=name)['KeyCount']:
            s3.upload_file(str(path),bucket,name)
        body=s3.get_object(Bucket=bucket,Key=name)['Body']
        h=hashlib.sha256()
        for chunk in body.iter_chunks(chunk_size=1024*1024):h.update(chunk)
        if h.hexdigest()!=sha:raise ValueError('Checkpoint mismatch')
        print(name)
if __name__=='__main__':
    try:main()
    except Exception as exc:raise SystemExit(type(exc).__name__+' during R2 check') from None
