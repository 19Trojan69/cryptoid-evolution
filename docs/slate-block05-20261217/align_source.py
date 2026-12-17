"""Align canonical tokens to independent raw ASR; no supplied-token recognition.
Run from this checkout after recognize.py produced both transcripts.
"""
from pathlib import Path
import json,re,math
ROOT=Path(__file__).resolve().parents[2]
DOC=Path(__file__).resolve().parent
repo=ROOT;data=json.loads((repo/'frontend/src/pages/story/robotCampaign.json').read_text())
scenes=[k for k,v in data.items() if 20<=v['level']<=24]
expected=[];groups=[]
for si,s in enumerate(scenes):
 for gi,g in enumerate(data[s]['timing']['groups']):
  inds=[]
  for w in g['words']:
   inds.append(len(expected));expected.append({'expected':w['text'],'scene':s,'slate':57+si,'level':data[s]['level'],'kind':data[s]['kind'],'groupIndex':gi})
  groups.append(inds)
norm=lambda s:re.sub('[^a-z0-9]','',s.lower().replace('’',"'"))
models={};details={}
for name in ['small.en','base.en']:
 raw=json.loads((DOC/f'transcript-{name}.json').read_text()); words=[w for s in raw['segments'] for w in s['words']]
 N=len(expected);M=len(words);dp=[[math.inf]*(M+1) for _ in range(N+1)];back={};dp[0][0]=0
 for i in range(N+1):
  for j in range(M+1):
   cost=dp[i][j]
   if not math.isfinite(cost):continue
   options=[]
   if i<N and j<M:options.append((i+1,j+1,0 if norm(expected[i]['expected'])==norm(words[j]['word']) else 1,'equal' if norm(expected[i]['expected'])==norm(words[j]['word']) else 'substitution'))
   if i<N:options.append((i+1,j,1.2,'unrecognized-canonical'))
   if j<M:options.append((i,j+1,1.2,'additional-asr'))
   for n in [2,3]:
    if i<N and j+n<=M and norm(expected[i]['expected'])==''.join(norm(w['word']) for w in words[j:j+n]):options.append((i+1,j+n,.05,'merged-asr-words'))
   for ni,nj,c,t in options:
    if cost+c<dp[ni][nj]-1e-8:dp[ni][nj]=cost+c;back[ni,nj]=(i,j,t)
 i=N;j=M;ops=[]
 while i or j:
  pi,pj,t=back[i,j];ops.append((pi,i,pj,j,t));i,j=pi,pj
 ops=ops[::-1];mapped=[None]*N;extra=[]
 for a,b,c,d,t in ops:
  if a==b:extra.extend(words[c:d]);continue
  assert b-a==1
  if c==d:mapped[a]={**expected[a],'model':name,'mapping':t,'word':None,'start':None,'end':None,'probability':None};continue
  mapped[a]={**expected[a],'model':name,'mapping':t,'word':' '.join(w['word'].strip() for w in words[c:d]),'start':words[c]['start'],'end':words[d-1]['end'],'probability':min(w['probability'] for w in words[c:d])}
 models[name]=mapped
 details[name]={'recognizedWords':len(words),'alignmentCost':dp[N][M],'exactMatches':sum(w['mapping']=='equal' for w in mapped),'mergedWords':sum(w['mapping']=='merged-asr-words' for w in mapped),'differences':[w for w in mapped if w['mapping']!='equal'],'additionalAsrWords':extra,'invalidDurations':[w for w in mapped if w['start'] is None or w['end']<=w['start']]}
choices=[]
for inds in groups:
 opts=[]
 for name,ws in models.items():
  part=[ws[i] for i in inds]
  valid=all(w['start'] is not None and w['end']>w['start'] for w in part) and all(a['end']<=b['start']+1e-7 for a,b in zip(part,part[1:]))
  if valid:opts.append((name,sum(w['mapping'] not in ['equal','merged-asr-words'] for w in part)+(.02 if name=='base.en' else 0),part))
 choices.append(opts)
 assert opts,('No fully positive independent group option', [expected[i] for i in inds])
# Choose whole-sentence models, maintaining natural source positions and non-overlap.
states=[{}]
for gi,opts in enumerate(choices):
 curr={}
 for oi,(name,cost,part) in enumerate(opts):
  if gi==0:curr[oi]=(cost,None);continue
  possible=[]
  for prev,(score,_) in states[-1].items():
   if choices[gi-1][prev][2][-1]['end']<=part[0]['start']+1e-7:possible.append((score+cost,prev))
  if possible:curr[oi]=min(possible)
 assert curr,('Group overlap',gi)
 states.append(curr)
index=min(states[-1],key=lambda k:states[-1][k][0]);selected=[]
for gi in range(len(choices)-1,-1,-1):
 selected.append(choices[gi][index]);index=states[gi+1][index][1]
selected=selected[::-1];flat=[w for _,_,part in selected for w in part]
alignment=[]
for si,s in enumerate(scenes):
 part=[dict(w) for w in flat if w['scene']==s]
 for w in part:w.pop('scene',None);w.pop('slate',None);w.pop('level',None);w.pop('kind',None)
 alignment.append({'scene':s,'slate':57+si,'level':data[s]['level'],'kind':data[s]['kind'],'words':part,'first':part[0]['start'],'last':part[-1]['end']})
report={'sceneCount':len(scenes),'wordCount':len(expected),'groupCount':len(groups),'modelGroupSelections':[{'scene':expected[groups[i][0]]['scene'],'groupIndex':expected[groups[i][0]]['groupIndex'],'model':name,'recognizedDifferences':sum(w['mapping'] not in ['equal','merged-asr-words'] for w in part)} for i,(name,_,part) in enumerate(selected)],'interSceneGaps':[{'previous':a['scene'],'next':b['scene'],'speechEnd':a['last'],'speechStart':b['first'],'gap':round(b['first']-a['last'],6),'midpoint':round((b['first']+a['last'])/2,6)} for a,b in zip(alignment,alignment[1:])],'wordsUnrecognizedByBothModels':[expected[i] for i in range(len(expected)) if all(models[n][i]['mapping']=='unrecognized-canonical' for n in models)],'independentOnly':True,'allDurationsPositive':True,'monotonicWithinScenes':True}
(DOC/'alignment.json').write_text(json.dumps(alignment,ensure_ascii=False,indent=2)+'\n')
(DOC/'alignment-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
(DOC/'asr-comparison.json').write_text(json.dumps(details,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'models':{n:{k:v for k,v in d.items() if k not in ['differences','additionalAsrWords','invalidDurations']} for n,d in details.items()},'invalidDurations':{n:d['invalidDurations'] for n,d in details.items()},'differences':{n:d['differences'] for n,d in details.items()},'gaps':report['interSceneGaps']},ensure_ascii=False,indent=2))
