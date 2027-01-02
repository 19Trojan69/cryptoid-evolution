"""Official Systran medium.en pinned-revision model, provider hash verified."""
from pathlib import Path
import datetime,hashlib,json,os,urllib.request
root=Path(__file__).resolve().parent
repo='Systran/faster-whisper-medium.en';rev='a29b04bd15381511a9af671baec01072039215e3'
expected_weight_sha='11b220779aea4c6f3ce9d2549c8a95ea869ed84066864b999531ef53e594fe5b'
api=f'https://huggingface.co/api/models/{repo}/revision/{rev}?blobs=true'
with urllib.request.urlopen(api,timeout=60) as r:provider=json.load(r)
assert provider['sha']==rev
(root/'provider-medium.en-revision.json').write_text(json.dumps(provider,indent=2)+'\n')
siblings={s['rfilename']:s for s in provider['siblings']}
assert siblings['model.bin']['lfs']['sha256']==expected_weight_sha
folder=root/'models/medium.en';folder.mkdir(parents=True,exist_ok=True)
info={'repo':repo,'revision':rev,'providerMetadataUrl':api,'files':{},'downloadedAtUtc':datetime.datetime.now(datetime.timezone.utc).isoformat()}
for filename in ['config.json','tokenizer.json','vocabulary.txt','model.bin']:
 target=folder/filename;s=siblings[filename];url=f'https://huggingface.co/{repo}/resolve/{rev}/{filename}'
 if not target.exists():
  existing=root/'models/small.en'/filename
  if filename in ['tokenizer.json','vocabulary.txt']:
   content=existing.read_bytes();gitsha=hashlib.sha1(f'blob {len(content)}\0'.encode()+content).hexdigest();assert gitsha==s['blobId'];os.link(existing,target)
  else:
   tmp=target.with_suffix(target.suffix+'.partial')
   with urllib.request.urlopen(url,timeout=120) as source,tmp.open('wb') as dest:
    size=0
    while chunk:=source.read(1024*1024):
     dest.write(chunk);size+=len(chunk)
     if size%(100*1024*1024)==0:print(f'{filename}: {size} downloaded',flush=True)
   tmp.replace(target)
 data=target.read_bytes();sha=hashlib.sha256(data).hexdigest();gitsha=hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest()
 assert len(data)==s['size']
 if 'lfs' in s:assert sha==s['lfs']['sha256']
 else:assert gitsha==s['blobId']
 info['files'][filename]={'sha256':sha,'bytes':len(data),'url':url,'providerBlobId':s['blobId'],'providerLfsSha256':s.get('lfs',{}).get('sha256'),'providerVerified':True}
 print(f'{filename}: verified {len(data)} bytes sha256 {sha}',flush=True)
manifest=root/'model-provenance.json';full=json.loads(manifest.read_text());full['medium.en']=info
manifest.write_text(json.dumps(full,indent=2)+'\n')
