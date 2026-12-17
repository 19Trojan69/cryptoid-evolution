"""Reproduce only official pinned model files into a separate private model root."""
import argparse,hashlib,json,os,urllib.request
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--provenance',type=Path,required=True);p.add_argument('--model-root',type=Path,required=True)
p.add_argument('--model',action='append',choices=['small.en','base.en','medium.en'])
a=p.parse_args();manifest=json.loads(a.provenance.read_text());a.model_root.mkdir(parents=True,exist_ok=True)
seen={}
for name in (a.model or ['small.en','base.en','medium.en']):
 info=manifest[name];folder=a.model_root/name;folder.mkdir(exist_ok=True)
 for filename,f in info['files'].items():
  target=folder/filename;expected=f['sha256'];url=f['url'];assert url.startswith(f'https://huggingface.co/{info["repo"]}/resolve/{info["revision"]}/')
  if not target.exists():
   if expected in seen:os.link(seen[expected],target)
   else:
    tmp=target.with_suffix(target.suffix+'.partial')
    with urllib.request.urlopen(url,timeout=120) as source,tmp.open('wb') as out:
     while chunk:=source.read(1024*1024):out.write(chunk)
    tmp.replace(target)
  content=target.read_bytes();assert len(content)==f['bytes']
  assert hashlib.sha256(content).hexdigest()==expected,(name,filename)
  if f.get('providerLfsSha256'):assert expected==f['providerLfsSha256']
  else:assert hashlib.sha1(f'blob {len(content)}\0'.encode()+content).hexdigest()==f['providerBlobId']
  seen[expected]=target;print(f'{name}/{filename}: SHA256+provider verified',flush=True)
