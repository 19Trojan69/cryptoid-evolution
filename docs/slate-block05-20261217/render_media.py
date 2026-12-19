"""Render reviewed original-rate Block05 intervals and scoped natural final ending."""
from pathlib import Path
import json,hashlib,subprocess,copy,math,argparse
import numpy as np
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--source',type=Path,required=True);args=p.parse_args()
REPO=Path(__file__).resolve().parents[2];DOC=Path(__file__).resolve().parent;OUT=REPO/'frontend/public/story/suno-block05-20261217'
SR=48000;CH=2;SOURCE=args.source.resolve();sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(SOURCE)=='620a3318ae6ea67f529fbb9737fd6aa45c735bf7ad6c57fb4cad22d4d1ffc966'
source=np.frombuffer(subprocess.check_output(['ffmpeg','-nostdin','-v','error','-i',str(SOURCE),'-map','0:a:0','-f','f32le','-acodec','pcm_f32le','-ar',str(SR),'-ac','2','pipe:1']),dtype='<f4').reshape(-1,2)
assert len(source)==13_376_640
OUT.mkdir(parents=True,exist_ok=True)
a=json.loads((DOC/'alignment.json').read_text());campaign=json.loads((REPO/'frontend/src/pages/story/robotCampaign.json').read_text())
mid=[round((x['last']+y['first'])*SR/2) for x,y in zip(a,a[1:])];starts=[0]+mid;ends=mid+[len(source)]
# At tight music gaps, extend only within the non-speech gap to allow 300ms
# squared fades plus 350ms unchanged speech guards. No spoken word is repeated.
for i in range(len(a)-1):
 last=round(a[i]['last']*SR);first=round(a[i+1]['first']*SR)
 ends[i]=max(ends[i],last+31_200);starts[i+1]=min(starts[i+1],first-31_200)
 assert starts[i+1]>=last+2_400 and ends[i]<=first-2_400
manifest={'schemaVersion':1,'sampleRate':SR,'channels':CH,'source':{'path':'docs/slate-block05-20261217/source-block05.mp3','libraryFileId':'libfile_fde3_f-3eda3c7af3648191941f9304f6d17860_e76b4b11a1a88191b2113517a34693a1','originalFilename':SOURCE.name,'sha256':sha(SOURCE),'decodedSamples':len(source)},'rate':1,'musicOnlyOverlaps':[],'clips':[]}
updates={}
for i,item in enumerate(a):
 scene=item['scene'];start=starts[i];end=ends[i];first=round(item['first']*SR);last=round(item['last']*SR)
 fadein=min(28_800,first-start-16_800);fadeout=min(28_800,end-last-16_800)
 assert fadein>=14_400 and fadeout>=14_400
 lead=max(0,28_800-(first-start));tail=max(0,86_400-(end-last))
 natural=i==len(a)-1
 if natural:fadeout=0;tail=max(tail,86_400-(end-13_375_680))
 cut=source[start:end].copy();cut[:fadein]*=(np.linspace(0,1,fadein,dtype=np.float64)**2)[:,None]
 if fadeout:cut[-fadeout:]*=(np.linspace(0,1,fadeout,dtype=np.float64)[::-1]**2)[:,None]
 pcm=np.concatenate((np.zeros((lead,CH),dtype=np.float32),cut,np.zeros((tail,CH),dtype=np.float32)));b=np.ascontiguousarray(pcm,dtype='<f4').tobytes();extension="wav" if item["slate"]==68 else "mp3";path=OUT/f"level-{item['level']}-{item['kind']}.{extension}"
 codec_args=['-codec:a','pcm_s16le'] if item['slate']==68 else ['-codec:a','libmp3lame','-b:a','320k','-write_xing','1']
 subprocess.run(['ffmpeg','-nostdin','-y','-v','error','-f','f32le','-ar',str(SR),'-ac','2','-i','pipe:0','-map_metadata','-1',*codec_args,str(path)],input=b,check=True)
 clip={'scene':scene,'slate':item['slate'],'path':str(path.relative_to(REPO)),'sha256':sha(path),'sourceStartSample':start,'sourceEndSample':end,'leadPadSamples':lead,'tailPadSamples':tail,'fadeInSamples':fadein,'fadeOutSamples':fadeout,'firstSpeechSample':first,'lastSpeechSample':last,'outputSamples':len(pcm),'expectedPcmSha256':hashlib.sha256(b).hexdigest(),'peak':float(np.max(np.abs(pcm))),'rate':1}
 if item['slate']==68:clip.update({'codec':'pcm_s16le','container':'WAV','floatSourceToPcm16Quantization':True,'codecSelectionReason':'No tested320kbps MP3 configuration met unchanged35dB SNR; use same-rate PCM16 WAV with measured quantization error, not mathematical losslessness'})
 if natural:clip.update({'endingTreatment':'preserve-original-natural-ending-without-added-fade','uncertainTailReviewIntervalSamples':[13_308_480,13_375_680],'sourceTailPcmSha256':hashlib.sha256(np.ascontiguousarray(source[last:end],dtype='<f4').tobytes()).hexdigest(),'finalTailReason':'Independent small model emits an unconfirmed phrase up to278.66s; preserve whole source tail unattenuated and add1.8s after that endpoint. No personal audibility claim.'})
 manifest['clips'].append(clip)
 groups=copy.deepcopy(campaign[scene]['timing']['groups']);words=iter(item['words'])
 for g in groups:
  for w in g['words']:
   aw=next(words);assert w['text']==aw['expected'];w['start']=round((round(aw['start']*SR)-start+lead)/SR,6);w['end']=round((round(aw['end']*SR)-start+lead)/SR,6)
 updates[scene]={'audio':str(path.relative_to(REPO/'frontend/public/story')),'timing':{'duration':round(len(pcm)/SR,6),'groups':groups}}
 print(item['slate'],scene,start/SR,end/SR,len(pcm)/SR,flush=True)
for prev,current in zip(manifest['clips'],manifest['clips'][1:]):
 if current['sourceStartSample']<prev['sourceEndSample']:
  count=prev['sourceEndSample']-current['sourceStartSample'];manifest['musicOnlyOverlaps'].append({'previousScene':prev['scene'],'currentScene':current['scene'],'sourceStartSample':current['sourceStartSample'],'sourceEndSample':prev['sourceEndSample'],'duplicatedMusicSamples':count,'duplicatedMusicSeconds':count/SR,'afterPreviousSpeechSeconds':(current['sourceStartSample']-prev['lastSpeechSample'])/SR,'beforeCurrentSpeechSeconds':(current['firstSpeechSample']-prev['sourceEndSample'])/SR,'classification':'aligned-non-speech-music-only'})
(DOC/'media-manifest.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n');(DOC/'runtime-campaign-updates.json').write_text(json.dumps(updates,indent=2,ensure_ascii=False)+'\n')
print('sourceFrames',len(source),'duplicatedMusicFrames',sum(x['duplicatedMusicSamples'] for x in manifest['musicOnlyOverlaps']),flush=True)
