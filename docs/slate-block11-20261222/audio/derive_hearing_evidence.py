"""Prepare current independent-model hearing hints, without inherited assistance.

Any actual extra raw ASR rows are preserved and require a source-specific review
before this helper may issue final hearing flags. No word-equality claim is made.
"""
from pathlib import Path
import hashlib,json
R=Path(__file__).resolve().parents[1]
SOURCE='9211327ce50e6e4ac068e584bf13673952685e2a403e412b78e4b4532ab367a6'
load=lambda p:json.loads(p.read_bytes())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
save=lambda p,d:p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
mapped=load(R/'alignment/mapped-models.json');models=mapped['models']
comparison=load(R/'alignment/asr-comparison.json');report=load(R/'alignment/alignment-report.json')
canonical=load(R/'canonical-map.json')
assert mapped['sourceSha256']==report['sourceSha256']==SOURCE
assert canonical['counts']=={'scenes':6,'words':363,'groups':46,'levels':2}
assert report['canonicalSnapshotSha256']==mapped['canonicalSnapshotSha256']==sha(R/'canonical-map.json')
assert set(models)=={'base.en','small.en'} and all(len(v)==363 for v in models.values())
assert report['groupCount']==46 and report['wordCount']==363 and report['sceneCount']==6
assert report['independentOnly'] is True and not report['supplementalAcousticGroups']
assert report['allDurationsPositive'] is True
items=[]
for model,words in models.items():
 for index,w in enumerate(words):
  if w['mapping']!='equal':items.append({**w,'canonicalWordIndex':index})
both=[]
for index in range(363):
 if all(words[index]['mapping']!='equal' for words in models.values()):
  w=models['small.en'][index]
  both.append({'canonicalWordIndex':index,'scene':w['scene'],'slate':w['slate'],'groupIndex':w['groupIndex'],'expected':w['expected'],'models':{m:words[index] for m,words in models.items()},'state':'open-human-review','confirmedSpokenError':False})
extra={model:d['additionalAsrWords'] for model,d in comparison.items()}
invalid={};transcripts={}
for model in ('small.en','base.en'):
 p=R/f'transcript-{model}.json';t=load(p)
 assert t['sourceSha256']==SOURCE and t['initialPrompt'] is None and t['hotwords'] is None
 assert t['expectedTextSupplied'] is False and t['canonicalTextProvided'] is False
 words=[w for s in t['segments'] for w in s['words']]
 invalid[model]=[w for w in words if w['end']<=w['start']];transcripts[model]=sha(p)
assert report['transcriptSha256']==mapped['transcriptSha256']==transcripts
unique=len({(w['scene'],w['groupIndex'],w['expected']) for w in items})
extra_rows=[{'model':model,'modelExtraIndex':index,'rawWord':word} for model,words in extra.items() for index,word in enumerate(words)]
if extra_rows:
 pending=R/'additional-asr-context-review-required.json'
 assert not pending.exists(),'Retain the original context diagnostic; use a separately reviewed next step'
 save(pending,{'schemaVersion':1,'sourceSha256':SOURCE,'originalFullTranscriptSha256':transcripts,'state':'requires-current-source-context-review','additionalRawObservations':len(extra_rows),'allOriginalAdditionalRawWordsPreserved':True,'rawTimesChanged':False,'rows':extra_rows,'humanListeningClaim':False,'spokenTextEqualityClaim':False})
 raise ValueError('Actual additional raw ASR observations require explicit current-source context review before final hearing flags')
review={'schemaVersion':1,'sourceSha256':SOURCE,'additionalRawObservations':len(extra_rows),'additionalUniqueCanonicalHints':0,'mappedRawRecognitionRows':len(items),'uniqueCanonicalHintGroups':unique,'bothModelsNonExactWordPositions':len(both),'allOriginalAdditionalRawWordsPreserved':True,'rawTimesChanged':False,'allRowsLinkToExistingPriorityHint':True,'machineContextClassificationDoesNotProveSpokenEquality':True,'humanListeningClaim':False,'rows':extra_rows}
assert not(R/'additional-asr-context-review.json').exists() and not(R/'hearing-flags.json').exists()
save(R/'additional-asr-context-review.json',review)
blockers=R/'alignment/alignment-blockers.json'
flags={'sourceSha256':SOURCE,'state':'open','humanListeningClaim':False,'machineRecognitionDoesNotProveSpokenMismatch':True,'allBothModelDifferencesRetained':True,'items':items,'bothModelsNonExact':both,'uniqueGroupedHearingHints':unique,'rawRecognitionEvidenceRows':len(items),'bothModelsNonExactWordDifferences':len(both),'initialTimingBlockerPreserved':blockers.exists(),'blockedIndependentGroups':len(load(blockers)['blockedGroups']) if blockers.exists() else 0,'allAlignedDurationsPositive':report['allDurationsPositive'],'rawIndependentInvalidTimingEntries':invalid,'invalidTimingTreatment':'Original raw timestamps remain unchanged. All46groups use positive monotonic original independent-model intervals. No interpolation, clamping, prompted recognition or canonical-assisted group is assumed.','originalFullTranscriptSha256':transcripts,'additionalRawAsrWords':extra,'additionalRawAsrContextReview':{'path':'additional-asr-context-review.json','sha256':sha(R/'additional-asr-context-review.json'),'additionalRawObservations':len(extra_rows),'additionalUniqueCanonicalHints':0,'mappedRawRecognitionRows':len(items),'totalMappedAndAdditionalRawObservations':len(items)+len(extra_rows),'machineClassificationNotSpokenEqualityProof':True},'independentAlignmentGroups':46,'supplementalAcousticAlignment':None,'supplementalAcousticGroups':[],'assistedWords':0}
save(R/'hearing-flags.json',flags)
print(json.dumps({'uniqueHints':unique,'mappedRows':len(items),'bothModelsPositions':len(both),'additionalRawObservations':len(extra_rows),'assistedWords':0,'originalZeroDurationEntries':sum(len(w) for w in invalid.values()),'hearingFlagsSha256':sha(R/'hearing-flags.json')}))
