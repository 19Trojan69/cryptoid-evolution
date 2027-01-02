"""Render original-rate Block04 source intervals; no voice or tempo changes."""
from pathlib import Path
import json,hashlib,subprocess,copy,math,argparse
import numpy as np
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--source',type=Path,required=True,help='Original uploaded MP3 retained outside Git')
args=parser.parse_args()
REPO=Path(__file__).resolve().parents[2]
DOC=REPO/'docs/slate-block04-20261216'; OUT=REPO/'frontend/public/story/suno-block04-20261216'
SOURCE=args.source.resolve(); SR=48000;CH=2
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(SOURCE)=='8996c1ac6217ea0d959d499509ce954a1a39bc7503aa474db55267b895c51e29', 'Expected the authorized original Block04 source'
source=np.frombuffer(subprocess.check_output(['ffmpeg','-nostdin','-v','error','-i',str(SOURCE),'-map','0:a:0','-f','f32le','-acodec','pcm_f32le','-ar',str(SR),'-ac','2','pipe:1']),dtype='<f4').reshape(-1,2)
DOC.mkdir(parents=True,exist_ok=True);OUT.mkdir(parents=True,exist_ok=True)
alignment=json.loads((DOC/'alignment.json').read_text());campaign=json.loads((REPO/'frontend/src/pages/story/robotCampaign.json').read_text())
boundaries=[0]+[round((a['last']+b['first'])*SR/2) for a,b in zip(alignment,alignment[1:])]+[len(source)]
manifest={'schemaVersion':1,'sampleRate':SR,'channels':CH,'source':{'path':'docs/slate-block04-20261216/source-block04.mp3','libraryFileId':'libfile_fde3_f-f6dfd74762088191b65578377ecbc0a8_e76b4b11a1a88191b2113517a34693a1','originalFilename':SOURCE.name,'sha256':sha(SOURCE),'decodedSamples':len(source)},'rate':1,'musicOnlyOverlaps':[],'clips':[]}
updates={}
for i,a in enumerate(alignment):
 scene=a['scene'];start,end=boundaries[i:i+2];first=round(a['first']*SR);last=round(a['last']*SR)
 assert start<=first<last<=end
 # Keep a 0.35 s unmodified music guard around estimated spoken words.
 fadein=min(round(.6*SR),first-start-round(.35*SR))
 fadeout=min(round(.6*SR),end-last-round(.35*SR))
 assert min(fadein,fadeout)>=2,(scene,start,end,first,last)
 lead=max(0,math.ceil(.6*SR)-(first-start));tail=max(0,math.ceil(1.8*SR)-(end-last))
 cut=source[start:end].copy()
 cut[:fadein]*=(np.linspace(0,1,fadein,dtype=np.float64)**2)[:,None]
 cut[-fadeout:]*=(np.linspace(0,1,fadeout,dtype=np.float64)[::-1]**2)[:,None]
 pcm=np.concatenate((np.zeros((lead,CH),dtype=np.float32),cut,np.zeros((tail,CH),dtype=np.float32)))
 pcm_bytes=np.ascontiguousarray(pcm,dtype='<f4').tobytes();path=OUT/f"level-{a['level']}-{a['kind']}.mp3"
 subprocess.run(['ffmpeg','-nostdin','-y','-v','error','-f','f32le','-ar',str(SR),'-ac','2','-i','pipe:0','-map_metadata','-1','-codec:a','libmp3lame','-b:a','320k','-write_xing','1',str(path)],input=pcm_bytes,check=True)
 item={'scene':scene,'slate':a['slate'],'path':str(path.relative_to(REPO)),'sha256':sha(path),'sourceStartSample':start,'sourceEndSample':end,'leadPadSamples':lead,'tailPadSamples':tail,'fadeInSamples':fadein,'fadeOutSamples':fadeout,'firstSpeechSample':first,'lastSpeechSample':last,'outputSamples':len(pcm),'expectedPcmSha256':hashlib.sha256(pcm_bytes).hexdigest(),'peak':float(np.max(np.abs(pcm))),'rate':1}
 manifest['clips'].append(item)
 groups=copy.deepcopy(campaign[scene]['timing']['groups']);aligned=iter(a['words'])
 for group in groups:
  for w in group['words']:
   aw=next(aligned);assert w['text']==aw['expected']
   w['start']=round((round(aw['start']*SR)-start+lead)/SR,6)
   w['end']=round((round(aw['end']*SR)-start+lead)/SR,6)
 updates[scene]={'audio':str(path.relative_to(REPO/'frontend/public/story')),'timing':{'duration':round(len(pcm)/SR,6),'groups':groups}}
 print(a['slate'],scene,round(start/SR,3),round(end/SR,3),round(first/SR,3),round(last/SR,3),len(pcm)/SR,flush=True)
(DOC/'media-manifest.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')
(DOC/'runtime-campaign-updates.json').write_text(json.dumps(updates,indent=2,ensure_ascii=False)+'\n')
print('source',len(source),len(source)/SR)
