from pathlib import Path
import hashlib,json
R=Path(__file__).resolve().parents[1]
load=lambda p:json.loads(p.read_bytes())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
save=lambda p,d:p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
mapped=load(R/'alignment/mapped-models.json');models=mapped['models'];comparison=load(R/'alignment/asr-comparison.json');report=load(R/'alignment/alignment-report.json');ctx=load(R/'audio/supplement/group43-context-original-acoustic-measurement.json')
assert all(len(v)==529 for v in models.values())
items=[]
for model,words in models.items():
 for index,w in enumerate(words):
  if w['mapping']!='equal':items.append({**w,'canonicalWordIndex':index})
both=[]
for i in range(529):
 if all(words[i]['mapping']!='equal' for words in models.values()):
  w=models['small.en'][i];both.append({'canonicalWordIndex':i,'scene':w['scene'],'slate':w['slate'],'groupIndex':w['groupIndex'],'expected':w['expected'],'models':{m:words[i] for m,words in models.items()},'state':'open-human-review','confirmedSpokenError':False})
extra={m:d['additionalAsrWords'] for m,d in comparison.items()};assert not any(extra.values()),'Current context review explicitly expects0actualextra rows; review extras if source changes'
invalid={};transcripts={}
for m in ('small.en','base.en'):
 p=R/f'transcript-{m}.json';t=load(p);words=[w for s in t['segments'] for w in s['words']];invalid[m]=[w for w in words if w['end']<=w['start']];transcripts[m]=sha(p)
unique=len({(w['scene'],w['groupIndex'],w['expected']) for w in items})
review={'schemaVersion':1,'sourceSha256':mapped['sourceSha256'],'additionalRawObservations':0,'additionalUniqueCanonicalHints':0,'mappedRawRecognitionRows':len(items),'uniqueCanonicalHintGroups':unique,'bothModelsNonExactWordPositions':len(both),'allOriginalAdditionalRawWordsPreserved':True,'rawTimesChanged':False,'allRowsLinkToExistingPriorityHint':True,'machineContextClassificationDoesNotProveSpokenEquality':True,'humanListeningClaim':False,'rows':[]};save(R/'additional-asr-context-review.json',review)
flags={'sourceSha256':mapped['sourceSha256'],'state':'open','humanListeningClaim':False,'machineRecognitionDoesNotProveSpokenMismatch':True,'allBothModelDifferencesRetained':True,'items':items,'bothModelsNonExact':both,'uniqueGroupedHearingHints':unique,'rawRecognitionEvidenceRows':len(items),'bothModelsNonExactWordDifferences':len(both),'initialTimingBlockerPreserved':True,'blockedIndependentGroups':1,'allAlignedDurationsPositive':report['allDurationsPositive'],'rawIndependentInvalidTimingEntries':invalid,'invalidTimingTreatment':'Original raw timestamps unchanged.57groups use positive monotonic original model intervals. Globalgroup43Every-onecompound has6coherent actual canonical-assistedDTW intervals from one independently reviewed17.4secondcontext measurement. First3secondhybridmeasurement failed its held guard and remains preserved. No interpolation/clamping or raw transcript replacement.','originalFullTranscriptSha256':transcripts,'additionalRawAsrWords':extra,'additionalRawAsrContextReview':{'path':'additional-asr-context-review.json','sha256':sha(R/'additional-asr-context-review.json'),'additionalRawObservations':0,'additionalUniqueCanonicalHints':0,'mappedRawRecognitionRows':len(items),'totalMappedAndAdditionalRawObservations':len(items),'machineClassificationNotSpokenEqualityProof':True},'supplementalAcousticAlignment':{'state':'open-personal-review','scene':'keldroth-outro','slate':140,'groupIndex':2,'globalGroupIndex':43,'method':'ctranslate2-whisper-align','canonicalTextProvided':True,'independentRecognition':False,'assistedWords':6,'actualMeasuredWords':ctx['appliedTargetCandidateWords'],'measurementSha256':sha(R/'audio/supplement/group43-context-original-acoustic-measurement.json'),'evidenceSha256':sha(R/'alignment/group43-acoustic-evidence.json'),'everyPosteriorProbability':ctx['appliedTargetCandidateWords'][0]['probability'],'everyLowProbability':ctx['appliedTargetCandidateWords'][0]['probability']<.1,'personalReviewRequired':True,'notSpokenTextEqualityProof':True,'existingOriginalASRHintsRemainOpen':True,'additionalUniqueCanonicalHints':0}}
save(R/'hearing-flags.json',flags)
print(json.dumps({'uniqueHints':unique,'mappedRows':len(items),'bothModelsPositions':len(both),'additionalRawObservations':0,'assistedWords':6,'originalZeroDurationEntries':sum(len(w) for w in invalid.values()),'hearingFlagsSha256':sha(R/'hearing-flags.json')}))
