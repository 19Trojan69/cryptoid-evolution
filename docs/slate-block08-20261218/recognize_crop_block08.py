import dataclasses,hashlib,importlib.metadata,json,pathlib,sys,time
import av,numpy as np
from faster_whisper import WhisperModel
name=sys.argv[1];start_s=float(sys.argv[2]);end_s=float(sys.argv[3]);root=pathlib.Path('/vercel/block08');source=root/'source.mp3';sha=hashlib.sha256(source.read_bytes()).hexdigest();assert sha=='988940ab959945f2bca6fad385777649a6e488487df0508bc782b0095c48f923'
resampler=av.AudioResampler(format='s16',layout='mono',rate=16000);chunks=[]
with av.open(str(source)) as container:
 for frame in container.decode(audio=0):
  for f in resampler.resample(frame):chunks.append(f.to_ndarray().reshape(-1))
 for f in resampler.resample(None):chunks.append(f.to_ndarray().reshape(-1))
audio=np.concatenate(chunks).astype(np.float32)/32768.0
crop=audio[round(start_s*16000):round(end_s*16000)];started=time.time()
model=WhisperModel(str(root/'models'/name),device='cpu',compute_type='int8',cpu_threads=2,num_workers=1,local_files_only=True)
segments,info=model.transcribe(crop,language='en',task='transcribe',beam_size=5,word_timestamps=True,initial_prompt=None,hotwords=None,vad_filter=False,condition_on_previous_text=True,temperature=0)
collected=[]
for s in segments:
 d=dataclasses.asdict(s);d['start']+=start_s;d['end']+=start_s
 for w in d['words']:w['start']+=start_s;w['end']+=start_s
 collected.append(d)
data={'model':name,'sourceSha256':sha,'sourceCropStart':start_s,'sourceCropEnd':end_s,'timeCoordinates':'absolute source seconds; raw crop word timestamps shifted by exact cropStart only','recognitionInputSha256Float32':hashlib.sha256(crop.tobytes()).hexdigest(),'independentRecognition':True,'initialPrompt':None,'hotwords':None,'canonicalTextProvided':False,'expectedTextSupplied':False,'computeType':'int8','cpuThreads':2,'beamSize':5,'temperature':0,'vadFilter':False,'wordTimestamps':True,'segments':collected,'info':dataclasses.asdict(info),'elapsedSeconds':time.time()-started,'humanListeningClaim':False,'provenance':{'method':'faster-whisper transcribe on real source crop with word timestamps; no expected text; same source decode then16k recognition resample','modelRepo':'Systran/faster-whisper-'+name,'modelRevision':{'base.en':'3d3d5dee26484f91867d81cb899cfcf72b96be6c','small.en':'d1d751a5f8271d482d14ca55d9e2deeebbae577f'}[name],'versions':{k:importlib.metadata.version(k) for k in ['faster-whisper','ctranslate2','huggingface-hub','numpy','tokenizers','av','onnxruntime']}}}
out=root/('crop-%s-%s-%s.json'%(name,start_s,end_s));out.write_text(json.dumps(data,indent=2)+'\n');print(out);print(json.dumps([{'start':s['start'],'end':s['end'],'text':s['text'],'words':s['words']} for s in collected]))
