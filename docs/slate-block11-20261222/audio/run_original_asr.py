from pathlib import Path
import datetime,gzip,hashlib,io,json,subprocess,sys,tarfile,time
ROOT=Path('/vercel/block11/audio')
model=sys.argv[1]
assert model in ('base.en','small.en')
script=ROOT/'recognize_block11.py'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(script)=='7ee1240e0c253ef5f71ee823d3f30a9f5df6dd7822bb1edbaa4b41917a41ae18'
assert sha(ROOT/'original.mp3')=='9211327ce50e6e4ac068e584bf13673952685e2a403e412b78e4b4532ab367a6'
transcript=ROOT/f'transcript-{model}.json';log=ROOT/f'asr-{model}.log';report=ROOT/f'asr-{model}-execution.json'
assert not any(p.exists() for p in (transcript,log,report))
started=datetime.datetime.now(datetime.timezone.utc).isoformat();timer=time.perf_counter()
with log.open('xb') as output:
 result=subprocess.run([sys.executable,str(script),model],stdout=output,stderr=subprocess.STDOUT)
elapsed=time.perf_counter()-timer
validation_error=None;data=None
if result.returncode==0:
 try:
  data=json.loads(transcript.read_bytes())
  assert data['sourceSha256']=='9211327ce50e6e4ac068e584bf13673952685e2a403e412b78e4b4532ab367a6'
  assert data['model']==model and data['initialPrompt'] is None and data['hotwords'] is None
  assert data['expectedTextSupplied'] is False and data['canonicalTextProvided'] is False
  assert data['revision']=={'base.en':'3d3d5dee26484f91867d81cb899cfcf72b96be6c','small.en':'d1d751a5f8271d482d14ca55d9e2deeebbae577f'}[model]
 except Exception as error:validation_error=type(error).__name__
passed=result.returncode==0 and validation_error is None
execution={'schemaVersion':1,'block':11,'model':model,'startedAt':started,'completedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'durationSeconds':elapsed,'childExitCode':result.returncode,'passed':passed,'validationErrorType':validation_error,'recognizerSha256':sha(script),'executionWrapperSha256':sha(Path(__file__)),'sourceSha256':'9211327ce50e6e4ac068e584bf13673952685e2a403e412b78e4b4532ab367a6','originalAsrExecutions':1,'canonicalTextSupplied':False,'modelDownloadAllowed':False,'transcriptSha256':sha(transcript) if transcript.exists() else None,'logSha256':sha(log),'segments':len(data['segments']) if data else None,'words':sum(len(s['words']) for s in data['segments']) if data else None}
report.write_text(json.dumps(execution,indent=2)+'\n')
files=[log,report]+([transcript] if transcript.exists() else [])
buf=io.BytesIO()
with tarfile.open(fileobj=buf,mode='w') as t:
 for p in files:
  raw=p.read_bytes();info=tarfile.TarInfo(p.name);info.size=len(raw);info.mode=0o600;info.mtime=0;t.addfile(info,io.BytesIO(raw))
raw=buf.getvalue();packed=gzip.compress(raw,mtime=0);folder=ROOT/f'.{model}-transfer';assert not folder.exists();folder.mkdir();parts=[]
for n,start in enumerate(range(0,len(packed),900)):
 b=packed[start:start+900];(folder/f'part-{n:03}.bin').write_bytes(b);parts.append({'index':n,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()})
summary={'tarBytes':len(raw),'tarSha256':hashlib.sha256(raw).hexdigest(),'gzipBytes':len(packed),'gzipSha256':hashlib.sha256(packed).hexdigest(),'parts':parts,'files':[{'name':p.name,'bytes':p.stat().st_size,'sha256':sha(p)} for p in files]}
(folder/'summary.json').write_text(json.dumps(summary,separators=(',',':'))+'\n')
print(json.dumps(execution));raise SystemExit(0 if passed else result.returncode or 1)
