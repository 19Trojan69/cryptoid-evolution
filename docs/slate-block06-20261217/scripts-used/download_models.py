"""Download original provider revision, verify LFS/Git and prior SHA256."""
from pathlib import Path
import datetime,hashlib,json,os,urllib.request
root=Path(__file__).resolve().parent
prior=json.loads((root.parents[1]/'cryptoid-evolution/docs/slate-block05-20261217/model-provenance.json').read_text())
results={};by_hash={}
for name in ['small.en','base.en']:
 entry=prior[name];repo=entry.get('repo',entry.get('model'));rev=entry['revision']
 api=f'https://huggingface.co/api/models/{repo}/revision/{rev}?blobs=true'
 with urllib.request.urlopen(api,timeout=60) as r: provider=json.load(r)
 assert provider['sha']==rev,(name,provider['sha'])
 (root/f'provider-{name}-revision.json').write_text(json.dumps(provider,indent=2)+'\n')
 model_dir=root/'models'/name;model_dir.mkdir(parents=True,exist_ok=True)
 info={'repo':repo,'revision':rev,'providerMetadataUrl':api,'files':{}}
 siblings={s['rfilename']:s for s in provider['siblings']}
 for filename,expected in entry['files'].items():
  target=model_dir/filename;sha=expected['sha256'];size=expected.get('bytes',expected.get('sizeBytes'))
  url=f'https://huggingface.co/{repo}/resolve/{rev}/{filename}'
  if not target.exists():
   if sha in by_hash: os.link(by_hash[sha],target)
   else:
    temporary=target.with_suffix(target.suffix+'.partial')
    with urllib.request.urlopen(url,timeout=120) as source,temporary.open('wb') as dest:
     while chunk:=source.read(1024*1024):dest.write(chunk)
    temporary.replace(target)
  data=target.read_bytes();actual=hashlib.sha256(data).hexdigest();assert actual==sha,(name,filename,actual,sha)
  assert len(data)==size,(name,filename,len(data),size)
  sibling=siblings[filename]
  gitsha=hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest()
  if 'lfs' in sibling:assert actual==sibling['lfs']['sha256']
  else:assert gitsha==sibling['blobId'],(name,filename,gitsha,sibling['blobId'])
  by_hash[sha]=target
  info['files'][filename]={'sha256':actual,'bytes':len(data),'url':url,'providerBlobId':sibling['blobId'],'providerLfsSha256':sibling.get('lfs',{}).get('sha256'),'providerVerified':True}
  print(f'{name}: {filename}: verified {len(data)} bytes sha256 {actual}',flush=True)
 results[name]=info
results['downloadedAtUtc']=datetime.datetime.now(datetime.timezone.utc).isoformat()
(root/'model-provenance.json').write_text(json.dumps(results,indent=2)+'\n')
