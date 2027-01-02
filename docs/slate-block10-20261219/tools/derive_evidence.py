#!/usr/bin/env python3
"""Derive fresh Block10 model envelopes and measured full ending; no rendering."""
from pathlib import Path
import hashlib,json,math
import numpy as np
WORK=Path(__file__).resolve().parents[1]
SR=48000
SHA='22140014ff0c58f547e9b59977a6cb3280b12c9da78924b77856f191d91f70cb'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def load(p):return json.loads(p.read_bytes())
def save(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def main():
 identity=load(WORK/'identity.json');assert identity['sha256']==SHA
 aligned=load(WORK/'alignment/alignment.json');mapped=load(WORK/'alignment/mapped-models.json');assert mapped['sourceSha256']==SHA
 assert [a['slate'] for a in aligned]==list(range(132,144))
 scenes=[]
 for a in aligned:
  endpoints=[]
  for model,words in mapped['models'].items():
   part=[v for v in words if v['scene']==a['scene']]
   valid=[v for v in part if type(v.get('start')) in (int,float) and type(v.get('end')) in (int,float) and math.isfinite(v['start']) and math.isfinite(v['end']) and v['end']>v['start']]
   assert valid
   first,last=min(valid,key=lambda v:v['start']),max(valid,key=lambda v:v['end'])
   endpoints.append({'model':model,'firstSpeechSample':round(first['start']*SR),'lastSpeechSample':round(last['end']*SR),'firstRecognizedWord':first['word'],'lastRecognizedWord':last['word'],'firstExpectedToken':first['expected'],'lastExpectedToken':last['expected'],'positiveMappedWords':len(valid),'excludedInvalidOrUnrecognizedWords':len(part)-len(valid),'firstMapping':first['mapping'],'lastMapping':last['mapping']})
  scenes.append({'scene':a['scene'],'slate':a['slate'],'firstSpeechSample':min(v['firstSpeechSample'] for v in endpoints),'lastSpeechSample':max(v['lastSpeechSample'] for v in endpoints),'modelEndpoints':endpoints,'selection':'union-of-positive-independent-model-word-intervals'})
 # The DP-mapped words do not include all recognizer token fragments. Extend
 # every scene envelope with every positive word from each ORIGINAL full ASR
 # stream. Ownership uses complete temporal partitions between the measured
 # canonical scene runs. An interval crossing a partition is ambiguous and
 # blocks planning rather than being silently assigned to one scene.
 midpoints=[round((a['lastSpeechSample']+b['firstSpeechSample'])/2) for a,b in zip(scenes,scenes[1:])]
 edges=[0]+midpoints+[identity['decodedFrames']]
 raw_assignments={};invalid_raw={}
 for model in ('small.en','base.en'):
  transcript=load(WORK/f'transcript-{model}.json');assert transcript['sourceSha256']==SHA
  words=[w for segment in transcript['segments'] for w in segment['words']]
  assigned=[];invalid=[]
  for index,word in enumerate(words):
   assert all(type(word[k]) in (int,float) and math.isfinite(word[k]) for k in ('start','end'))
   assert 0<=word['start']<=word['end']<=identity['decodedFrames']/SR
   if word['end']==word['start']:
    invalid.append({'rawWordIndex':index,**word});continue
   first,last=round(word['start']*SR),round(word['end']*SR);assert first<last
   owners=[i for i in range(len(scenes)) if edges[i]<=first and last<=edges[i+1]]
   assert len(owners)==1, ('Raw word crosses a scene partition',model,index,word,owners)
   scene=scenes[owners[0]]
   assigned.append({'rawWordIndex':index,'scene':scene['scene'],'slate':scene['slate'],'sourceStartSample':first,'sourceEndSample':last,**word})
  raw_assignments[model]=assigned;invalid_raw[model]=invalid
  assert len(assigned)+len(invalid)==len(words)
  for scene in scenes:
   part=[w for w in assigned if w['scene']==scene['scene']];assert part
   endpoint=next(v for v in scene['modelEndpoints'] if v['model']==model)
   endpoint['mappedFirstSpeechSample']=endpoint['firstSpeechSample'];endpoint['mappedLastSpeechSample']=endpoint['lastSpeechSample']
   endpoint['allRawPositiveWords']=len(part)
   endpoint['firstSpeechSample']=min(w['sourceStartSample'] for w in part)
   endpoint['lastSpeechSample']=max(w['sourceEndSample'] for w in part)
   endpoint['firstRawRecognizedWord']=min(part,key=lambda w:w['sourceStartSample'])
   endpoint['lastRawRecognizedWord']=max(part,key=lambda w:w['sourceEndSample'])
 for scene in scenes:
  scene['firstSpeechSample']=min(v['firstSpeechSample'] for v in scene['modelEndpoints'])
  scene['lastSpeechSample']=max(v['lastSpeechSample'] for v in scene['modelEndpoints'])
  scene['selection']='union-of-ALL-positive-original-independent-ASR-word-intervals-including-unmatched-fragments'
 raw_proof={'schemaVersion':1,'sourceSha256':SHA,'sampleRate':SR,'ownershipMethod':'Complete raw intervals in disjoint partitions whose boundaries are midpoints between original DP-aligned measured scene runs; crossing or ambiguous intervals block planning. No recognizer word is split, shifted, interpolated or discarded.','partitionEdgesSamples':edges,'allRawPositiveIntervalsAssignedExactlyOnce':True,'sceneBoundaryCrossingIntervals':[],'models':raw_assignments,'rawZeroDurationEntriesPreserved':invalid_raw,'humanListeningClaim':False}
 save(WORK/'raw-asr-scene-assignments.json',raw_proof)
 alignment_report=load(WORK/'alignment/alignment-report.json')
 envelope={'schemaVersion':1,'sourceSha256':SHA,'sampleRate':SR,'alignmentSha256':sha(WORK/'alignment/alignment.json'),'alignmentReportSha256':sha(WORK/'alignment/alignment-report.json'),'mappedModelsSha256':sha(WORK/'alignment/mapped-models.json'),'rawAsrSceneAssignmentsSha256':sha(WORK/'raw-asr-scene-assignments.json'),'allPositiveRawAsrWordsIncluded':True,'transcriptSha256':alignment_report['transcriptSha256'],'originalFullTranscriptSha256':{m:sha(WORK/f'transcript-{m}.json') for m in ('small.en','base.en')},'scenes':scenes,'humanListeningClaim':False,'machineBoundariesAreNotSampleExactSilenceMeasurements':True};save(WORK/'boundary-envelopes.json',envelope)
 source=np.memmap(WORK/'source.f32',dtype='<f4',mode='r').reshape(-1,2);frames=len(source);assert frames==identity['decodedFrames']
 end=scenes[-1]['lastSpeechSample'];raw_checks={};uncertain=end
 for m in ('small.en','base.en'):
  tr=load(WORK/f'transcript-{m}.json');words=[w for s in tr['segments'] for w in s['words']];valid=[w for w in words if w['end']>w['start']];assert valid
  extra=[w for w in valid if round(w['end']*SR)>end];raw_checks[m]={'lastRawRecognizedWord':valid[-1],'recognizedWordIntervalsAfterConservativeEnd':extra};uncertain=max(uncertain,max(round(w['end']*SR) for w in valid))
 assert uncertain<=frames
 decision='guarded-fade' if frames-uncertain>=28800+16800 else 'preserve-natural'
 stats=[]
 for label,start in [('tail-after-outer-model-speech',end),('last-3-seconds',frames-3*SR),('last-1.8-seconds',frames-round(1.8*SR)),('proposed-600ms-fade',frames-28800),('last-100ms',frames-4800)]:
  part=source[start:frames];peak=float(np.max(np.abs(part)));rms=float(np.sqrt(np.mean(part.astype(np.float64)**2)));stats.append({'label':label,'startSample':start,'endSample':frames,'durationSeconds':len(part)/SR,'peakLinear':peak,'peakDbfs':20*math.log10(peak) if peak>0 else None,'rmsLinear':rms,'rmsDbfs':20*math.log10(rms) if rms>0 else None,'float32leSha256':hashlib.sha256(np.ascontiguousarray(part,dtype='<f4').tobytes()).hexdigest()})
 ending={'schemaVersion':1,'block':10,'sourceSha256':SHA,'decodedFloat32leSha256':identity['decodedFloat32leSha256'],'decodedSourceFrames':frames,'decodedSourceDurationSeconds':frames/SR,'decision':decision,'alignmentSha256':sha(WORK/'alignment/alignment.json'),'boundaryEnvelopesSha256':sha(WORK/'boundary-envelopes.json'),'transcriptSha256':envelope['transcriptSha256'],'completeSourceEndingRetained':True,'lastScene':scenes[-1]['scene'],'lastSlate':143,'conservativeLastSpeechSample':end,'uncertainTailEndSample':uncertain if uncertain>end else None,'lastSpeechByModel':scenes[-1]['modelEndpoints'],'proposedFade':{'type':'squared' if decision=='guarded-fade' else 'no-added-fade','samples':28800 if decision=='guarded-fade' else 0,'seconds':.6 if decision=='guarded-fade' else 0,'sourceStartSample':frames-28800 if decision=='guarded-fade' else None,'sourceEndSample':frames,'speechGuardSamples':frames-28800-uncertain if decision=='guarded-fade' else None,'speechGuardSeconds':(frames-28800-uncertain)/SR if decision=='guarded-fade' else None,'minimumRequiredSpeechGuardSamples':16800},'measuredSourceTail':stats,'rawIndependentEndingChecks':raw_checks,'decisionBasis':'Full original decoded source through final frame is retained; choose added600ms squared fade only if complete raw independent speech endpoints leave at least350ms separation. No prior block tail constants or guessed spoken words reused. Timings are model estimates and not a human hearing check.','humanListeningClaim':False,'spokenTextEqualityClaim':False,'sourceTailPreservedThroughEndingFrame':True};save(WORK/'ending-review.json',ending)
 print(json.dumps({'scenes':12,'endingTreatment':decision,'lastSpeech':end/SR,'uncertainEnd':uncertain/SR,'sourceEnd':frames/SR,'gaps':[{'previous':a['scene'],'next':b['scene'],'gapSeconds':(b['firstSpeechSample']-a['lastSpeechSample'])/SR} for a,b in zip(scenes,scenes[1:])]},indent=2))
if __name__=='__main__':main()
