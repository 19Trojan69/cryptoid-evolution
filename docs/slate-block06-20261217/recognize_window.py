"""Independent prompt-free ASR of an identified continuous original-source context window."""
import argparse,copy,dataclasses,datetime,hashlib,importlib.metadata,json,platform,subprocess,time
from pathlib import Path
import numpy as np
from faster_whisper import WhisperModel
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--source',required=True,type=Path);p.add_argument('--source-sha256',required=True)
p.add_argument('--model',choices=['small.en','base.en','medium.en'],required=True)
p.add_argument('--start-source-sample',type=int,required=True);p.add_argument('--end-source-sample',type=int,required=True)
p.add_argument('--output',type=Path,required=True);p.add_argument('--cpu-threads',type=int,default=4)
args=p.parse_args();root=Path(__file__).resolve().parent;started=time.time();started_at=datetime.datetime.now(datetime.timezone.utc).isoformat()
source_sha=hashlib.sha256(args.source.read_bytes()).hexdigest();assert source_sha==args.source_sha256
provenance=json.loads((root/'model-provenance.json').read_text())[args.model];model_path=root/'models'/args.model
for name,info in provenance['files'].items():assert hashlib.sha256((model_path/name).read_bytes()).hexdigest()==info['sha256'],name
assert args.start_source_sample%3==0 and args.end_source_sample%3==0
start=args.start_source_sample//3;end=args.end_source_sample//3;offset=args.start_source_sample/48000
# Original source is decoded in full; only recognition input is cropped/resampled.
full_audio=np.frombuffer(subprocess.check_output(['ffmpeg','-nostdin','-v','error','-i',str(args.source),'-map','0:a:0','-f','f32le','-ar','16000','-ac','1','pipe:1']),dtype='<f4').copy()
assert 0<=start<end<=len(full_audio);audio=full_audio[start:end].copy()
model=WhisperModel(str(model_path),device='cpu',compute_type='int8',cpu_threads=args.cpu_threads,num_workers=1,local_files_only=True)
segments,info=model.transcribe(audio,language='en',task='transcribe',beam_size=5,word_timestamps=True,initial_prompt=None,hotwords=None,vad_filter=False,condition_on_previous_text=False,temperature=0)
local=[]
for s in segments:
 local.append(dataclasses.asdict(s));print(f'{offset+s.start:.2f}-{offset+s.end:.2f}: {s.text}',flush=True)
global_segments=copy.deepcopy(local)
for s in global_segments:
 s['start']+=offset;s['end']+=offset
 for w in s['words']:w['start']+=offset;w['end']+=offset
 # seek remains the model's local mel-frame seek, retained unchanged.
data={'model':args.model,'repo':provenance['repo'],'revision':provenance['revision'],'source':str(args.source.resolve()),'sourceSha256':source_sha,'independent':True,'initialPrompt':None,'hotwords':None,'expectedTextSupplied':False,'canonicalTextProvided':False,'computeType':'int8','device':'cpu','cpuThreads':args.cpu_threads,'beamSize':5,'temperature':0,'vadFilter':False,'wordTimestamps':True,'language':'en','task':'transcribe','conditionOnPreviousText':False,'window':{'sourceSampleRate':48000,'startSourceSample':args.start_source_sample,'endSourceSample':args.end_source_sample,'globalOffsetSeconds':offset,'startAsrSample':start,'endAsrSample':end,'recognitionSampleRate':16000,'durationSeconds':len(audio)/16000,'recognitionInputSha256':hashlib.sha256(audio.tobytes()).hexdigest(),'boundaryRationale':'Continuous broader context whose boundaries are outside all estimated speech from both original independent runs; no target speech cut.'},'timestampConversion':'segments and words in segments use exact addition of known source-window offset; localSegments retain unchanged model-local times; no word boundary interpolation','inputConversion':'full source decoded by ffmpeg float32 mono16000Hz then exact sample slice for ASR only','versions':{key:importlib.metadata.version(key) for key in ['faster-whisper','ctranslate2','huggingface-hub','numpy','tokenizers','av','onnxruntime']},'python':platform.python_version(),'info':dataclasses.asdict(info),'localSegments':local,'segments':global_segments,'startedAtUtc':started_at,'elapsedSeconds':time.time()-started,'humanListeningClaim':False,'browserAcceptanceClaim':False}
args.output.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n');print(f'Wrote {args.output}: {len(global_segments)} segments/{sum(len(s["words"]) for s in global_segments)} words/{data["elapsedSeconds"]:.2f}s',flush=True)
