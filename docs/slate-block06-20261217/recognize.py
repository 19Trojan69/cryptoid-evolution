"""Independent, prompt-free ASR from verified original source and pinned local models."""
import argparse,dataclasses,datetime,hashlib,importlib.metadata,json,platform,subprocess,time
from pathlib import Path
import numpy as np
from faster_whisper import WhisperModel

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--source',required=True,type=Path)
p.add_argument('--source-sha256',required=True)
p.add_argument('--model',choices=['small.en','base.en'],required=True)
p.add_argument('--output',type=Path,required=True)
p.add_argument('--cpu-threads',type=int,default=4)
args=p.parse_args();root=Path(__file__).resolve().parent
started=time.time();started_at=datetime.datetime.now(datetime.timezone.utc).isoformat()
source_sha=hashlib.sha256(args.source.read_bytes()).hexdigest()
assert source_sha==args.source_sha256,(source_sha,args.source_sha256)
provenance=json.loads((root/'model-provenance.json').read_text())[args.model]
model_path=root/'models'/args.model
for name,info in provenance['files'].items():
 assert hashlib.sha256((model_path/name).read_bytes()).hexdigest()==info['sha256'],name
print(f'Beginning independent {args.model} on SHA256 {source_sha}',flush=True)
model=WhisperModel(str(model_path),device='cpu',compute_type='int8',cpu_threads=args.cpu_threads,num_workers=1,local_files_only=True)
# Conversion is exclusive to recognition. Playable media remains original 48 kHz stereo.
audio=np.frombuffer(subprocess.check_output(['ffmpeg','-nostdin','-v','error','-i',str(args.source),'-map','0:a:0','-f','f32le','-ar','16000','-ac','1','pipe:1']),dtype='<f4').copy()
segments,info=model.transcribe(audio,language='en',task='transcribe',beam_size=5,word_timestamps=True,initial_prompt=None,hotwords=None,vad_filter=False,condition_on_previous_text=True,temperature=0)
collected=[]
for s in segments:
 collected.append(dataclasses.asdict(s))
 print(f'{s.start:.2f}-{s.end:.2f}: {s.text}',flush=True)
data={'model':args.model,'repo':provenance['repo'],'revision':provenance['revision'],'source':str(args.source.resolve()),'sourceSha256':source_sha,'independent':True,'initialPrompt':None,'hotwords':None,'expectedTextSupplied':False,'canonicalTextProvided':False,'computeType':'int8','device':'cpu','cpuThreads':args.cpu_threads,'beamSize':5,'temperature':0,'vadFilter':False,'wordTimestamps':True,'language':'en','task':'transcribe','conditionOnPreviousText':True,'inputConversion':'ffmpeg decoded float32 mono 16000 Hz only for ASR','versions':{key:importlib.metadata.version(key) for key in ['faster-whisper','ctranslate2','huggingface-hub','numpy','tokenizers','av','onnxruntime']},'python':platform.python_version(),'info':dataclasses.asdict(info),'segments':collected,'startedAtUtc':started_at,'elapsedSeconds':time.time()-started,'humanListeningClaim':False,'browserAcceptanceClaim':False}
args.output.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
print(f'Wrote {args.output}: {len(collected)} segments / {sum(len(s["words"]) for s in collected)} words / {data["elapsedSeconds"]:.2f}s',flush=True)
