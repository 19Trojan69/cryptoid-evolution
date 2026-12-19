from pathlib import Path
import hashlib,json,difflib
root=Path(__file__).resolve().parents[1];out=root/'tools';out.mkdir(exist_ok=True)
common={'b902127fa7936590175f84708eead8afb6d3c968b74ae9f7addce773571b183c':'22140014ff0c58f547e9b59977a6cb3280b12c9da78924b77856f191d91f70cb','13_574_400':'11_616_000','Block09':'Block10','block09':'block10','range(117, 132)':'range(132, 144)','range(117,132)':'range(132,144)'}
specific={
'align_source.py':{'*3 == 15':'*3 == 12','default=25':'default=45','default=29':'default=48','default=72':'default=132','default=655':'default=529','default=71':'default=58'},
'derive_evidence.py':{"'block':9":"'block':10","'lastSlate':131":"'lastSlate':143","'scenes':15":"'scenes':12"},
'plan_intervals.py':{'len(alignment) == 15':'len(alignment) == 12','range(40, 45)':'range(45, 49)','len({item[\'scene\'] for item in alignment}) == 15':'len({item[\'scene\'] for item in alignment}) == 12','== 634':'== 529'},
'render_media.py':{'== 634':'== 529','== 70':'== 58'},
'verify_media.py':{'== 15':'== 12','Require15distinct':'Require12distinct','Slates117–131required':'Slates132–143required','exactly15final':'exactly12final','index == 14':'index == 11','== 634 and groups == 70':'== 529 and groups == 58','Expected634canonical tokens/70groups':'Expected529canonical tokens/58groups',"'orderedRuntimeWords': 634":"'orderedRuntimeWords': 529","'orderedSentenceGroups': 70":"'orderedSentenceGroups': 58"}}
records=[]
for name,changes in specific.items():
 src=root.parent/'block09/tools'/name;before=src.read_text();after=before;applied=[]
 for old,new in {**common,**changes}.items():
  count=after.count(old)
  if old in changes:assert count>0,(name,old)
  if count:after=after.replace(old,new);applied.append({'from':old,'to':new,'count':count})
 compile(after,str(out/name),'exec');(out/name).write_text(after)
 records.append({'name':name,'priorSha256':hashlib.sha256(before.encode()).hexdigest(),'sha256':hashlib.sha256(after.encode()).hexdigest(),'replacements':applied})
 (out/(name+'.diff')).write_text(''.join(difflib.unified_diff(before.splitlines(True),after.splitlines(True),fromfile='block09/tools/'+name,tofile='block10/tools/'+name)))
identity=json.loads((root/'audio/source-identity.json').read_text());compatible={'schemaVersion':1,'sourcePath':identity['sourcePath'],'originalFilename':identity['sourceName'],'libraryFileId':'libfile_fde3_f-0f9470b327d08191ba809cf226d4bace_e76b4b11a1a88191b2113517a34693a1','sha256':identity['sourceSha256'],'fileSizeBytes':identity['sourceBytes'],'sampleRate':48000,'channels':2,'decodedFrames':identity['decodedFrames'],'decodedDurationSeconds':identity['decodedSeconds'],'decodedFloat32leBytes':identity['decodedBytes'],'decodedFloat32leSha256':identity['decodedFloat32leSha256'],'containerDurationSeconds':identity['nominalContainerDurationSeconds'],'codec':'mp3','rate':1,'block':10,'slateRange':[132,143],'levelRange':[45,48]};(root/'identity.json').write_text(json.dumps(compatible,indent=2)+'\n')
pcm=root/'source.f32'
if not pcm.exists():pcm.symlink_to('audio/source-f32le.pcm')
(root/'audio/tool-adaptation-provenance.json').write_text(json.dumps({'sourceIdentity':compatible,'changesOnlySourceIdentityScopeCountsAndBlockMetadata':True,'qualityConstraintsUnchanged':{'minSnrDb':35,'minFadeSamples':14400,'minSpeechGuardSamples':16800,'minOverlapSpeechGuardSamples':2400,'minLeadSamples':28800,'minTailSamples':86400},'tools':records,'applicationQualificationCases':0,'noMediaRenderedYet':True},indent=2)+'\n')
print(json.dumps({'preparedTools':len(records),'sha256s':{r['name']:r['sha256'] for r in records}}))
