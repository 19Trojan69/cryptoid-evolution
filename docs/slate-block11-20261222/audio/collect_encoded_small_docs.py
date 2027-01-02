from pathlib import Path
import json,base64,hashlib,gzip,io,tarfile
R=Path('/workspace/scratch/38dd3bdf8bb6/block11');p=R/'audio/.transport/encoded-small-doc-parts.json';d=json.loads(p.read_bytes());sha=lambda b:hashlib.sha256(b).hexdigest();s=d['summary'];h=d['header'];sb=b''.join(base64.b64decode(x,validate=True) for x in d['summaryBase64Parts']);assert len(sb)==h['bytes'] and sha(sb)==h['sha256'] and json.loads(sb)==s
parts=[base64.b64decode(x,validate=True) for x in d['partsBase64']];assert len(parts)==len(s['parts'])
for b,a in zip(parts,s['parts']):assert len(b)==a['bytes'] and sha(b)==a['sha256']
z=b''.join(parts);assert len(z)==s['gzipBytes'] and sha(z)==s['gzipSha256'];raw=gzip.decompress(z);assert len(raw)==s['tarBytes'] and sha(raw)==s['tarSha256'];expected={x['name']:x for x in s['files']};written=[]
with tarfile.open(fileobj=io.BytesIO(raw),mode='r:') as t:
 members=t.getmembers();assert len(members)==len(expected) and set(x.name for x in members)==set(expected)
 for m in members:
  assert m.isfile() and not Path(m.name).is_absolute() and '..' not in Path(m.name).parts
  b=t.extractfile(m).read();e=expected[m.name];assert len(b)==e['bytes'] and sha(b)==e['sha256'];target=R/m.name if m.name.startswith('rendered/') else R/'audio'/m.name
  target.parent.mkdir(parents=True,exist_ok=True)
  if target.exists():assert target.read_bytes()==b
  else:target.write_bytes(b)
  written.append({'nativeRelativePath':m.name,'localPath':str(target),'bytes':len(b),'sha256':sha(b)})
receipt={'passed':True,'source':'/vercel/block11-rendered/.media-docs-transfer','transport':'900-byte native reads; full summary/part/gzip/CRC/tar/member validation','header':h,'tarBytes':len(raw),'tarSha256':sha(raw),'gzipBytes':len(z),'gzipSha256':sha(z),'members':written}
out=R/'audio/encoded-media-small-docs-transfer-receipt.json';assert not out.exists();out.write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps({'passed':True,'receiptSha256':sha(out.read_bytes()),'members':written},indent=2))

