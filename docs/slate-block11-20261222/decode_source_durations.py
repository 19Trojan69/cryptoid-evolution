#!/usr/bin/env python3
"""Read-only fresh full-source frame/hash evidence for all149 actual recordings."""
from pathlib import Path
import argparse
import hashlib
import json
import platform
import re
import subprocess

BASE='348644d8cb9431b65ac638ffc6d23c124e1e3652'
DATES={1:'20261212',2:'20261215',3:'20261215',4:'20261216',5:'20261217',6:'20261217',7:'20261218',8:'20261218',9:'20261219',10:'20261219',11:'20261222'}
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--repo',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
 root=a.repo.resolve();assert not a.output.exists(),'Use a fresh evidence file'
 campaign=json.loads((root/'frontend/src/pages/story/robotCampaign.json').read_bytes())
 active=[(scene,item) for scene,item in campaign.items() if re.match(r'^suno-block(?:0[1-9]|1[01])-',item['audio'])]
 assert len(active)==149 and len(set(s for s,_ in active))==149
 manifests={n:json.loads((root/f'docs/slate-block{n:02d}-{DATES[n]}/media-manifest.json').read_bytes()) for n in DATES}
 cmd=['ffmpeg','-nostdin','-v','error','-i','ACTUAL_EXISTING_CLIP','-map','0:a:0','-f','f32le','-acodec','pcm_f32le','-ar','48000','-ac','2','pipe:1']
 result={'schemaVersion':1,'sampleRate':48000,'channels':2,'decodedClips':149,'sourceBaselineCommit':BASE,
  'sourcePreservation':'Read-only decode of all actual149 candidate recordings; no encoding or copying',
  'decodeCommand':cmd,'toolchain':{'python':platform.python_version(),'ffmpeg':subprocess.check_output(['ffmpeg','-version'],text=True).splitlines()[0]},'clips':[]}
 sha=lambda b:hashlib.sha256(b).hexdigest()
 for scene,item in active:
  n=int(re.match(r'^suno-block(\d+)-',item['audio']).group(1));matches=[c for c in manifests[n]['clips'] if c['scene']==scene];assert len(matches)==1
  clip=matches[0];name='frontend/public/story/'+item['audio'];data=(root/name).read_bytes()
  assert clip['path']==name and sha(data)==clip['sha256'],scene
  command=cmd.copy();command[5]=str(root/name)
  pcm=subprocess.check_output(command);assert len(pcm)%8==0;frames=len(pcm)//8
  authored=round(item['timing']['duration']*48000)
  assert frames==clip['outputSamples']==authored,(scene,frames,clip['outputSamples'],authored)
  result['clips'].append({'block':n,'scene':scene,'slate':clip['slate'],'path':name,'sha256':sha(data),
   'independentlyDecodedOutputSamples':frames,'manifestOutputSamples':clip['outputSamples'],
   'decodedFloat32leSha256':sha(pcm),'authoredDurationSamples':authored})
  print(json.dumps({'scene':scene,'samples':frames,'passed':True}),flush=True)
 assert [c['slate'] for c in result['clips']]==list(range(1,150))
 a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(result,indent=2)+'\n')
 print(json.dumps({'passed':True,'decodedClips':149,'output':str(a.output)}))
if __name__=='__main__':main()
