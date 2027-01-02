"""Independent, prompt-free ASR with pinned model revisions (not listening approval)."""
import argparse,dataclasses,hashlib,importlib.metadata,json,subprocess,time
from pathlib import Path
import numpy as np
from faster_whisper import WhisperModel
from huggingface_hub import snapshot_download
MODELS={
 'small.en':('Systran/faster-whisper-small.en','d1d751a5f8271d482d14ca55d9e2deeebbae577f'),
 'base.en':('Systran/faster-whisper-base.en','3d3d5dee26484f91867d81cb899cfcf72b96be6c'),
}
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--source',required=True,type=Path);p.add_argument('--model',choices=MODELS,required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--download-root',type=Path);args=p.parse_args()
started=time.time();repo,revision=MODELS[args.model]
path=snapshot_download(repo,revision=revision,cache_dir=args.download_root,allow_patterns=['config.json','model.bin','tokenizer.json','vocabulary.*'])
model=WhisperModel(path,device='cpu',compute_type='int8',cpu_threads=4,num_workers=1)
# ffmpeg avoids a PyAV19 API incompatibility in faster-whisper1.2.1 decode_audio.
# This input conversion is exclusive to ASR; no exported audio is resampled.
audio=np.frombuffer(subprocess.check_output(['ffmpeg','-nostdin','-v','error','-i',str(args.source),'-map','0:a:0','-f','f32le','-ar','16000','-ac','1','pipe:1']),dtype='<f4').copy()
segments,info=model.transcribe(audio,language='en',task='transcribe',beam_size=5,word_timestamps=True,initial_prompt=None,hotwords=None,vad_filter=False,condition_on_previous_text=True,temperature=0)
data={'model':args.model,'repo':repo,'revision':revision,'sourceSha256':hashlib.sha256(args.source.read_bytes()).hexdigest(),'independent':True,'initialPrompt':None,'hotwords':None,'expectedTextSupplied':False,'computeType':'int8','device':'cpu','beamSize':5,'temperature':0,'vadFilter':False,'wordTimestamps':True,'versions':{key:importlib.metadata.version(key) for key in ['faster-whisper','ctranslate2','huggingface-hub']},'info':dataclasses.asdict(info),'segments':[dataclasses.asdict(s) for s in segments]}
data['elapsedSeconds']=time.time()-started
args.output.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
