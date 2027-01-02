"""One source-bound canonical-assisted acoustic alignment, never ASR recognition."""
from pathlib import Path
import hashlib,json,dataclasses,inspect,importlib.metadata,time,copy
import av,numpy as np
from faster_whisper import WhisperModel
from faster_whisper.audio import pad_or_trim
from faster_whisper.tokenizer import Tokenizer
from faster_whisper.transcribe import merge_punctuations
from huggingface_hub import snapshot_download
ROOT=Path('/vercel/block10/audio')
SOURCE_SHA='22140014ff0c58f547e9b59977a6cb3280b12c9da78924b77856f191d91f70cb'
REV='d1d751a5f8271d482d14ca55d9e2deeebbae577f'
START,END=164.8,182.2
WORDS=['The', 'stations', 'agreed', 'to', 'keep', 'the', 'lanes', 'open', 'while', 'they', 'work', 'through', 'a', 'genuine', 'disagreement.', 'Their', 'inspectors', 'found', 'shadow', 'shipments', 'marked', 'as', 'relief', 'stock.', 'Every', 'one', 'lists', 'a', 'different', 'shipyard.', 'The', 'crew', 'at', 'our', 'repaired', 'outer', 'ring', 'recognized', 'a', 'serial', 'mark', 'under', 'the', 'new', 'labels.']
TEXT=' '+' '.join(WORDS)
def sha(b):return hashlib.sha256(b).hexdigest()
def main():
 start=time.time();source=ROOT/'source.mp3';assert sha(source.read_bytes())==SOURCE_SHA
 out=ROOT/'group43-context-acoustic-measurement.json';assert not out.exists()
 resampler=av.AudioResampler(format='s16',layout='mono',rate=16000);chunks=[]
 with av.open(str(source)) as c:
  for f in c.decode(audio=0):
   for x in resampler.resample(f):chunks.append(x.to_ndarray().reshape(-1))
  for x in resampler.resample(None):chunks.append(x.to_ndarray().reshape(-1))
 audio=np.concatenate(chunks).astype(np.float32)/32768.0;crop=np.ascontiguousarray(audio[round(START*16000):round(END*16000)])
 assert len(crop)==278400
 path=snapshot_download('Systran/faster-whisper-small.en',revision=REV,local_dir='/vercel/block08/models/small.en',local_files_only=True,allow_patterns=['config.json','model.bin','tokenizer.json','vocabulary.txt','preprocessor_config.json'])
 model_files={p.name:{'sha256':sha(p.read_bytes()),'bytes':p.stat().st_size} for p in Path(path).iterdir() if p.is_file()}
 model=WhisperModel(path,device='cpu',compute_type='int8',cpu_threads=2,num_workers=1,local_files_only=True)
 tokenizer=Tokenizer(model.hf_tokenizer,model.model.is_multilingual,task='transcribe',language='en');tokens=tokenizer.encode(TEXT)
 features=model.feature_extractor(crop);num_frames=features.shape[-1]-1
 assert num_frames==len(crop)//model.feature_extractor.hop_length==1740
 encoder=model.encode(pad_or_trim(features))
 measured=model.find_alignment(tokenizer,[tokens],encoder,num_frames)[0]
 raw=[]
 for w in measured:
  raw.append({k:(v.item() if isinstance(v,np.generic) else v) for k,v in w.items()})
 merged=copy.deepcopy(raw)
 merge_punctuations(merged,'','.')
 merged=[w for w in merged if w['word'].strip()]
 result={'schemaVersion':1,'sourceSha256':SOURCE_SHA,'scene':'keldroth-outro','slate':140,'groupIndex':2,'globalGroupIndex':43,'method':'ctranslate2-whisper-align','canonicalTextProvided':True,'independentRecognition':False,'arbitraryInterpolation':False,'cropStartSeconds':START,'cropEndSeconds':END,'recognitionRate':16000,'cropFloat32leSha256':sha(crop.astype('<f4').tobytes()),'canonicalWords':WORDS,'canonicalText':TEXT,'textTokens':tokens,'featureShape':list(features.shape),'numFrames':num_frames,'model':'small.en','revision':REV,'modelFiles':model_files,'rawRelativeAlignment':raw,'punctuationMergedRelativeAlignment':merged,'punctuationPolicy':'Official cached merge_punctuations append-period only; lexical word time values unchanged','punctuationFunctionSha256':sha(inspect.getsource(merge_punctuations).encode()),'absoluteWords':[{'expected':w['word'].strip(),'start':round(START+float(w['start']),6),'end':round(START+float(w['end']),6),'probability':float(w['probability']),'model':'canonical-assisted-ctranslate2-whisper-align','independentRecognition':False} for w in merged],'apiSourceSha256':sha(inspect.getsource(WhisperModel.find_alignment).encode()),'versions':{n:importlib.metadata.version(n) for n in ['faster-whisper','ctranslate2','numpy','av','tokenizers']},'elapsedSeconds':time.time()-start,'humanListeningClaim':False,'spokenTextEqualityClaim':False,'originalRawTranscriptsModified':False}
 out.write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
 # Only targetgroup43 is applied; all45contextmeasurements remain raw evidence.
 assert [w['expected'] for w in result['absoluteWords']]==WORDS
 target=result['absoluteWords'][24:30]
 assert [w['expected'] for w in target]==['Every','one','lists','a','different','shipyard.']
 assert all(START<w['start']<w['end']<END for w in target)
 assert all(a['end']<=b['start'] for a,b in zip(target,target[1:]))
 assert target[0]['start']>173.88, 'Target begins before previous original reachable group ends'
 assert target[-1]['end']<=177.70, 'Target extends into following original group'
 result['appliedTargetCandidateWords']=target
 result['previousOriginalReachableEndSeconds']=173.88
 result['followingOriginalEarliestStartSeconds']=177.70
 result['targetStrictlyInsideContext']=True
 result['targetValidationPassed']=True
 result['onlyTarget6WordsMayBeApplied']=True
 out.write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
 print(json.dumps({'measuredTargetWords':target,'elapsedSeconds':result['elapsedSeconds']}))
if __name__=='__main__':main()
