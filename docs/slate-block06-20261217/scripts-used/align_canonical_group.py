"""Explicit canonical-assisted acoustic DTW; never independent recognition."""
import argparse,copy,datetime,hashlib,importlib.metadata,json,subprocess,time
from pathlib import Path
import numpy as np
from faster_whisper import WhisperModel
from faster_whisper.audio import pad_or_trim
from faster_whisper.tokenizer import Tokenizer
from faster_whisper.transcribe import merge_punctuations
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--source',required=True,type=Path);p.add_argument('--source-sha256',required=True)
p.add_argument('--canonical-map',required=True,type=Path);p.add_argument('--scene',required=True);p.add_argument('--group-index',type=int,required=True)
p.add_argument('--model',choices=['small.en','base.en','medium.en'],required=True)
p.add_argument('--context-before-groups',type=int,default=0);p.add_argument('--context-after-groups',type=int,default=0)
p.add_argument('--start-source-sample',type=int,required=True);p.add_argument('--end-source-sample',type=int,required=True)
p.add_argument('--output',type=Path,required=True)
args=p.parse_args();root=Path(__file__).resolve().parent;started=time.time()
sha=lambda b:hashlib.sha256(b).hexdigest()
source_sha=sha(args.source.read_bytes());assert source_sha==args.source_sha256
canonical_bytes=args.canonical_map.read_bytes();canonical=json.loads(canonical_bytes)
scene=next(s for s in canonical['scenes'] if s['sceneId']==args.scene)
group=scene['timing']['groups'][args.group_index];expected=[w['text'] for w in group['words']]
all_groups=[(s,g) for s in canonical['scenes'] for g in s['timing']['groups']]
target_group=next(i for i,(s,g) in enumerate(all_groups) if s['sceneId']==args.scene and g['index']==args.group_index)
context=all_groups[max(0,target_group-args.context_before_groups):target_group+args.context_after_groups+1]
before_words=sum(len(g['words']) for s,g in all_groups[max(0,target_group-args.context_before_groups):target_group])
all_expected=[w['text'] for s,g in context for w in g['words']];text=' '.join(all_expected)
provenance=json.loads((root/'model-provenance.json').read_text())[args.model];model_path=root/'models'/args.model
for name,info in provenance['files'].items():assert sha((model_path/name).read_bytes())==info['sha256'],name
assert args.start_source_sample%3==0 and args.end_source_sample%3==0
start=args.start_source_sample//3;end=args.end_source_sample//3;offset=args.start_source_sample/48000
full_audio=np.frombuffer(subprocess.check_output(['ffmpeg','-nostdin','-v','error','-i',str(args.source),'-map','0:a:0','-f','f32le','-ar','16000','-ac','1','pipe:1']),dtype='<f4').copy()
assert 0<=start<end<=len(full_audio);audio=full_audio[start:end].copy()
model=WhisperModel(str(model_path),device='cpu',compute_type='int8',cpu_threads=4,num_workers=1,local_files_only=True)
tokenizer=Tokenizer(model.hf_tokenizer,model.model.is_multilingual,task='transcribe',language='en')
text_tokens=tokenizer.encode(text)
features=model.feature_extractor(audio);num_frames=features.shape[-1]-1
padded=pad_or_trim(features[..., :num_frames]);encoded=model.encode(padded)
result=model.model.align(encoded,tokenizer.sot_sequence,[text_tokens],num_frames,median_filter_width=7)[0]
# Standard faster-whisper find_alignment conversion of the native acoustic DTW path.
path=[(int(a),int(b)) for a,b in result.alignments]
text_indices=np.array([a for a,b in path]);time_indices=np.array([b for a,b in path])
words,word_tokens=tokenizer.split_to_word_tokens(text_tokens+[tokenizer.eot])
word_boundaries=np.pad(np.cumsum([len(t) for t in word_tokens[:-1]]),(1,0))
jumps=np.pad(np.diff(text_indices),(1,0),constant_values=1).astype(bool)
jump_times=time_indices[jumps]/model.tokens_per_second
starts=jump_times[word_boundaries[:-1]];ends=jump_times[word_boundaries[1:]]
probs=[float(np.mean(result.text_token_probs[i:j])) for i,j in zip(word_boundaries[:-1],word_boundaries[1:])]
raw_words=[{'word':w,'tokens':ts,'start':float(a),'end':float(b),'probability':pr} for w,ts,a,b,pr in zip(words,word_tokens,starts,ends,probs)]
merged=copy.deepcopy(raw_words);merge_punctuations(merged,'\"\'“¿([{-','\"\'.。,，!！?？:：”)]}、')
merged=[w for w in merged if w['word']]
assert len(merged)==len(all_expected) and [w['word'].strip() for w in merged]==all_expected
selected=merged[before_words:before_words+len(expected)]
final=[{'expected':e,'word':w['word'].strip(),'tokens':w['tokens'],'start':offset+w['start'],'end':offset+w['end'],'probability':w['probability']} for e,w in zip(expected,selected)]
valid={'canonicalTokenMatch':len(selected)==len(expected) and [w['word'].strip() for w in selected]==expected,'allDurationsPositive':all(w['end']>w['start'] for w in final),'nonoverlapping':all(a['end']<=b['start']+1e-8 for a,b in zip(final,final[1:])),'withinSourceWindow':all(offset<=w['start']<=w['end']<=args.end_source_sample/48000 for w in final)}
data={'sourceSha256':source_sha,'scene':args.scene,'slate':scene['slate'],'groupIndex':args.group_index,'method':'ctranslate2-whisper-align','canonicalTextProvided':True,'independentRecognition':False,'arbitraryInterpolation':False,'canonicalText':' '.join(expected),'suppliedAlignmentText':text,'contextGroups':[{'scene':s['sceneId'],'groupIndex':g['index']} for s,g in context],'words':final,'validation':valid,'provenance':{'model':args.model,'repo':provenance['repo'],'revision':provenance['revision'],'modelFiles':provenance['files'],'canonicalMap':str(args.canonical_map.resolve()),'canonicalMapSha256':sha(canonical_bytes),'canonicalScenePointer':f'/scenes/{canonical["scenes"].index(scene)}/timing/groups/{args.group_index}/words','sourceSampleRate':48000,'startSourceSample':args.start_source_sample,'endSourceSample':args.end_source_sample,'globalOffsetSeconds':offset,'recognitionSampleRate':16000,'startAsrSample':start,'endAsrSample':end,'windowDurationSeconds':len(audio)/16000,'inputAudioSha256':sha(audio.tobytes()),'inputConversion':'Original full source decoded float32 mono16k for analysis only, then exact continuous window samples; production audio unchanged','features':{'shape':list(features.shape),'sha256':sha(features.tobytes()),'nonPaddingFrames':num_frames,'encoderInputShape':list(padded.shape),'encoderInputSha256':sha(padded.tobytes()),'featureExtractorConfig':{'samplingRate':model.feature_extractor.sampling_rate,'hopLength':model.feature_extractor.hop_length,'nFft':model.feature_extractor.n_fft,'nMels':model.model.n_mels}},'alignmentConfig':{'api':'ctranslate2.models.Whisper.align','device':'cpu','computeType':'int8','cpuThreads':4,'medianFilterWidth':7,'tokensPerSecond':model.tokens_per_second,'startSequence':tokenizer.sot_sequence,'canonicalTextTokens':text_tokens,'initialPrompt':None,'hotwords':None,'recognitionGenerateCalled':False,'durationHeuristicsUsed':False,'wordBoundaryInterpolation':False,'punctuationMerge':'official faster_whisper.transcribe.merge_punctuations merges punctuation text/tokens only; acoustic lexical boundaries unchanged'},'nativeAlignmentPath':path,'nativeTextTokenProbabilities':[float(x) for x in result.text_token_probs],'nativeLocalDtwWords':raw_words,'mergedLocalWords':merged,'timestampConversion':'Exact known window offset added to native DTW lexical word boundaries; no arbitrary split or duration interpolation','versions':{key:importlib.metadata.version(key) for key in ['faster-whisper','ctranslate2','numpy','tokenizers']},'scriptSha256':sha(Path(__file__).read_bytes()),'createdAtUtc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'elapsedSeconds':time.time()-started,'officialApiDocumentation':'https://opennmt.net/CTranslate2/python/ctranslate2.models.Whisper.html#ctranslate2.models.Whisper.align'},'limitations':'Canonical-assisted model acoustic alignment estimates; cannot establish human audibility, exact phonetic truth or device/browser acceptance. Independent raw ASRs are retained separately.'}
args.output.write_text(json.dumps(data,indent=2)+'\n');print(json.dumps({'model':args.model,'words':final,'validation':valid,'output':str(args.output)},indent=2))
