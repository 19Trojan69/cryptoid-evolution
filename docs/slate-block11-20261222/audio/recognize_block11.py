import dataclasses,datetime,hashlib,importlib.metadata,json,pathlib,sys,time
import av, numpy as np
from faster_whisper import WhisperModel
from huggingface_hub import snapshot_download
name=sys.argv[1];rev={'base.en':'3d3d5dee26484f91867d81cb899cfcf72b96be6c','small.en':'d1d751a5f8271d482d14ca55d9e2deeebbae577f'}[name]
root=pathlib.Path('/vercel/block11/audio');source=root/'original.mp3';sha=hashlib.sha256(source.read_bytes()).hexdigest();assert sha=='9211327ce50e6e4ac068e584bf13673952685e2a403e412b78e4b4532ab367a6'
start=time.time();model_path=snapshot_download('Systran/faster-whisper-'+name,revision=rev,local_dir=str(pathlib.Path('/vercel/block08/models')/name),local_files_only=True,allow_patterns=['config.json','model.bin','tokenizer.json','vocabulary.txt','preprocessor_config.json'])
files={p.name:{'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size} for p in pathlib.Path(model_path).iterdir() if p.is_file()}
print('MODEL_READY',name,rev,flush=True)
model=WhisperModel(model_path,device='cpu',compute_type='int8',cpu_threads=2,num_workers=1,local_files_only=True)
resampler=av.AudioResampler(format='s16',layout='mono',rate=16000);chunks=[]
with av.open(str(source)) as container:
 for frame in container.decode(audio=0):
  for f in resampler.resample(frame):chunks.append(f.to_ndarray().reshape(-1))
 for f in resampler.resample(None):chunks.append(f.to_ndarray().reshape(-1))
audio=np.concatenate(chunks).astype(np.float32)/32768.0
segments,info=model.transcribe(audio,language='en',task='transcribe',beam_size=5,word_timestamps=True,initial_prompt=None,hotwords=None,vad_filter=False,condition_on_previous_text=True,temperature=0)
collected=[]
for s in segments:
 collected.append(dataclasses.asdict(s));print(f'{s.start:.2f}-{s.end:.2f}: {s.text}',flush=True)
data={'model':name,'repo':'Systran/faster-whisper-'+name,'revision':rev,'sourceSha256':sha,'independent':True,'initialPrompt':None,'hotwords':None,'expectedTextSupplied':False,'canonicalTextProvided':False,'computeType':'int8','device':'cpu','cpuThreads':2,'beamSize':5,'temperature':0,'vadFilter':False,'wordTimestamps':True,'language':'en','task':'transcribe','conditionOnPreviousText':True,'inputConversion':'PyAV19 direct decode + AudioResampler mono16k s16 converted float32 for recognition only','versions':{k:importlib.metadata.version(k) for k in ['faster-whisper','ctranslate2','huggingface-hub','numpy','tokenizers','av','onnxruntime']},'info':dataclasses.asdict(info),'segments':collected,'elapsedSeconds':time.time()-start,'modelFiles':files,'humanListeningClaim':False,'browserAcceptanceClaim':False}
(root/f'transcript-{name}.json').write_text(json.dumps(data,indent=2,ensure_ascii=False));print('FINISHED',name,len(collected),sum(len(s['words']) for s in collected),flush=True)
