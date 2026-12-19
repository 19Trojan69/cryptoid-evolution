#!/usr/bin/env python3
"""Check the bounded candidate against the exact published Testnet baseline."""
from pathlib import Path
import argparse,hashlib,json,subprocess,importlib.util

BASE='806105fc91a718b345decdf62e9930a5712e1f42'
BRANCH='codex/slate-block10-testnet-20261219'
DOCS='docs/slate-block10-20261219'
MEDIA='frontend/public/story/suno-block10-20261219'
PRODUCT=['frontend/src/pages/story/robotCampaign.json','frontend/src/pages/story/storySequence.test.mjs','frontend/scripts/original-media-contract.json','docs/localization-20261209/media-inventory.json','vercel.json']
SCENES=['level-45', 'vezrakh', 'vezrakh-outro', 'level-46', 'orzhaven', 'orzhaven-outro', 'level-47', 'keldroth', 'keldroth-outro', 'level-48', 'zhavrek', 'zhavrek-outro']
def require(v,m):
 if not v: raise ValueError(m)
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--repo',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--integrator',type=Path,required=True);a=ap.parse_args();r=a.repo
 git=lambda *args:subprocess.check_output(['git',*args],cwd=r)
 spec=importlib.util.spec_from_file_location('integrator',a.integrator);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
 base=lambda n:git('show',BASE+':'+n)
 sha=lambda b:hashlib.sha256(b).hexdigest()
 raw0=base(PRODUCT[0]).decode();raw1=(r/PRODUCT[0]).read_text();c0=json.loads(raw0);c1=json.loads(raw1)
 require(list(c0)==list(c1) and len(c1)==149,'Campaign scene inventory/order changed')
 spans0=m.object_spans(raw0);spans1=m.object_spans(raw1)
 unchanged=[]
 for s in c0:
  if s not in SCENES:
   require(raw0[slice(*spans0[s])]==raw1[slice(*spans1[s])],f'Unrelated raw scene changed: {s}');unchanged.append(s)
  else:
   require(set(c0[s])==set(c1[s]),f'Scene fields changed: {s}')
   for field in c0[s]:
    if field not in ['audio','timing']:require(c0[s][field]==c1[s][field],f'Scene field changed: {s}/{field}')
   require([(g['kind'],[w['text'] for w in g['words']]) for g in c0[s]['timing']['groups']]==[(g['kind'],[w['text'] for w in g['words']]) for g in c1[s]['timing']['groups']],f'Canonical words/groups changed: {s}')
 require(len(unchanged)==137,'Wrong unrelated-scene count')
 actual_words=sum(len(g['words']) for s in SCENES for g in c1[s]['timing']['groups']);actual_groups=sum(len(c1[s]['timing']['groups']) for s in SCENES)
 require((actual_words,actual_groups)==(529,58),'Canonical aggregate word/group counts changed')
 sequence=m.patch_sequence_test(base(PRODUCT[1]).decode()).encode()
 require((r/PRODUCT[1]).read_bytes()==sequence,'Sequence patch differs from reviewed bounded adaptation')
 cfg0=base('vercel.json');cfg1=(r/'vercel.json').read_bytes();anchor=b'    "deploymentEnabled": {\n';addition=b'      "'+BRANCH.encode()+b'": false,\n'
 require(cfg0.count(anchor)==1 and addition not in cfg0,'Branch guard baseline drift')
 require(cfg1==cfg0.replace(anchor,anchor+addition),'Vercel config changed beyond own false branch guard')
 locale_paths=git('ls-tree','-r','--name-only',BASE,'frontend/src/locales').decode().splitlines()
 locale_hashes={}
 for name in locale_paths:
  data=(r/name).read_bytes();require(data==base(name),f'Localized source changed: {name}');locale_hashes[name]=sha(data)
 contract=json.loads((r/PRODUCT[2]).read_bytes());inventory=json.loads((r/PRODUCT[3]).read_bytes())
 require(len(contract['entries'])==360 and contract['expectedCounts']=={'audio':150,'raster':210},'Contract inventory changed')
 require(len(inventory['audio'])==150,'Inventory audio count changed')
 for name,key in [(PRODUCT[2],'entries'),(PRODUCT[3],'audio')]:
  old=base(name).decode();new=(r/name).read_text();old_fields=m.object_spans(old);new_fields=m.object_spans(new)
  for field in old_fields:
   if field!=key:require(old[slice(*old_fields[field])]==new[slice(*new_fields[field])],f'Unrelated inventory top-level field changed: {name}/{field}')
  oarr=m.array_spans(old,old_fields[key][0]);narr=m.array_spans(new,new_fields[key][0]);require(len(oarr)==len(narr),'Inventory count changed')
  for ob,nb in zip(oarr,narr):
   entry=json.loads(old[slice(*ob)])
   if entry.get('scene') not in SCENES:require(old[slice(*ob)]==new[slice(*nb)],'Unrelated raw inventory entry changed')
 changed=git('diff','--name-only',BASE).decode().splitlines()+git('ls-files','--others','--exclude-standard').decode().splitlines()
 changed=sorted(set(changed));expected=set(PRODUCT)
 for name in changed:
  require(name in expected or name.startswith(DOCS+'/') or name.startswith(MEDIA+'/') or name=='.github/workflows/slate-block10-playback.yml',f'Unexpected changed path: {name}')
 media_manifest=json.loads((r/DOCS/'media-manifest.json').read_bytes());require(media_manifest['source']['sha256']=='22140014ff0c58f547e9b59977a6cb3280b12c9da78924b77856f191d91f70cb','Wrong Block10 source identity')
 require(media_manifest['sampleRate']==48000 and media_manifest['channels']==2 and media_manifest['rate']==1,'Media format/rate changed')
 clips=media_manifest['clips'];require(len(clips)==12 and [c['scene'] for c in clips]==SCENES and [c['slate'] for c in clips]==list(range(132,144)),'Expected twelve ordered final media identities')
 media_files=sorted((r/MEDIA).glob('*'));require(len(media_files)==12 and all(p.is_file() and not p.is_symlink() and p.suffix in ('.mp3','.wav') for p in media_files),'Expected exactly12 final reviewed audio assets')
 require({p.relative_to(r).as_posix() for p in media_files}=={c['path'] for c in clips},'Unexpected or omitted final media file')
 for clip in clips:
  p=r/clip['path'];require(sha(p.read_bytes())==clip['sha256'],'Final media hash mismatch')
  require(clip['path']=='frontend/public/story/'+c1[clip['scene']]['audio'],'Final media/runtime path mismatch')
 unchanged_audio=[]
 old_contract=json.loads(base(PRODUCT[2]))
 for entry in old_contract['entries']:
  if entry['kind']!='audio' or entry.get('scene') in SCENES:continue
  data=(r/entry['path']).read_bytes();require(sha(data)==entry['sha256'] and m.blob(data)==entry['gitBlob'],'Prior active audio bytes changed: '+entry['path']);unchanged_audio.append(entry['path'])
 require(len(unchanged_audio)==138,'All138 other active audio files including opening must remain unchanged')
 require(all('source.mp3'!=p.name and 'Block 10' not in p.name for p in media_files),'Raw owner source included')
 result={'schemaVersion':1,'baselineCommit':BASE,'baselineTree':'30b35685534f2a60044b821126c248fe80801096','sceneIds':SCENES,'changedScenes':12,'unchangedRawCampaignScenes':137,'canonicalWords':actual_words,'canonicalGroups':actual_groups,'localizationFilesUnchanged':locale_hashes,'ownWorkBranchAutomaticDeploymentDisabled':True,'allOtherVercelConfigBytesUnchanged':True,'priorRawContractInventoryEntriesUnchanged':True,'unchangedActiveAudioPathsIncludingOpening':unchanged_audio,'candidateFiles':{n:{'bytes':(r/n).stat().st_size,'sha256':sha((r/n).read_bytes())} for n in changed},'personalHearingApproved':False,'browserAcceptanceApproved':False,'passed':True}
 a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'passed':True,'files':len(changed),'media':12,'unchangedScenes':137,'localeFiles':len(locale_hashes)}))
if __name__=='__main__':main()
