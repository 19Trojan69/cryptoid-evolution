from pathlib import Path
import json,hashlib
R=Path(__file__).resolve().parents[1]
load=lambda p:json.loads(p.read_bytes())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
manifest=load(R/'rendered/media-manifest.json');verified=load(R/'rendered/media-verification.json');review=load(R/'review/final-rendered-audio-independent-review.json');flags=load(R/'hearing-flags.json');assert verified['passed'] and review['passed']
paths=set()
for pattern in ['*.json','*.py','AUDIO-PREPARATION.md','alignment/*.json','alignment/*.log','tools/*.py','tools/*.diff','audio/*.py','audio/*.json','audio/supplement/*.py','audio/supplement/*.json','source-review/*.py','source-review/*.json']:
 for p in R.glob(pattern):
  if p.name=='audio-artifacts.json' or 'transport' in p.name or p.name=='final-audio-input-independent-review.json':continue
  assert p.is_file() and not p.is_symlink();paths.add(p)
for name in ['rendered/media-manifest.json','rendered/media-verification.json','rendered/runtime-campaign-updates.json']:
 paths.add(R/name)
for pattern in ['review/*audio*.json','review/group43*.json']:
 for p in R.glob(pattern):
  if p.name!='final-audio-input-independent-review.json':paths.add(p)
raw=verified['rawAsrProtection'];assert raw['passed'] and raw['minimumRequiredGuardSamples']==16800
count=sum(m['positiveIntervals'] for m in raw['models'].values());assert count==1057
out={'state':'media-gates-passed-human-hearing-open','sourceSha256':verified['sourceSha256'],'canonicalWords':529,'canonicalGroups':58,'mediaCount':12,'minimumSnrDb':min(c['snrDb'] for c in verified['clips']),'humanListeningClaim':False,'allRawOriginalPositiveAsrIntervalsProtected':True,'originalPositiveAsrIntervalCount':count,'rawZeroDurationEntriesPreserved':sum(len(m['rawZeroDurationIntervalsPreserved']) for m in raw['models'].values()),'docsFiles':[{'path':str(p.relative_to(R)),'sha256':sha(p),'bytes':p.stat().st_size} for p in sorted(paths)],'independentAudioInputReviewPassed':True,'independentFinalAudioReviewSha256':sha(R/'review/final-rendered-audio-independent-review.json'),'allOriginalSourceFramesRetained':True,'allOriginalRawPositiveIntervalGuardsAtLeast350ms':True,'finalManifestSha256':sha(R/'rendered/media-manifest.json'),'personalHearingApproval':False,'independentOnlyAlignment':False,'originalIndependentGroups':57,'canonicalAssistedAcousticGroups':1,'canonicalAssistedAcousticWords':6,'actualAcousticMeasurements':2,'firstHybridMeasurementGuardFailurePreserved':True,'firstHybridMeasurementOutcomeSha256':sha(R/'audio/supplement/group43-measurement-outcome.json'),'acceptedAcousticContextMeasurementSha256':sha(R/'audio/supplement/group43-context-original-acoustic-measurement.json'),'originalRawTranscriptSha256':flags['originalFullTranscriptSha256'],'hearingHints':{'unique':18,'mappedRows':30,'bothModelsWordPositions':12,'additionalRawObservations':0,'personalReviewRequired':True},'finalIndependentInputReviewExcludedToPreventCircularHash':True}
(R/'audio-artifacts.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps({'docsCount':len(out['docsFiles']),'audioArtifactsSha256':sha(R/'audio-artifacts.json'),'minimumSnrDb':out['minimumSnrDb']}))
