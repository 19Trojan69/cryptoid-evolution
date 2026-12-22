"""Freeze actual Block11 audio inputs after encoded-media and independent review.

This never renders, recognizes, changes timing or grants personal hearing. The
final input-review receipt is excluded to avoid a circular hash dependency.
"""
from pathlib import Path
import hashlib,json
R=Path(__file__).resolve().parents[1]
load=lambda p:json.loads(p.read_bytes())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
SOURCE='9211327ce50e6e4ac068e584bf13673952685e2a403e412b78e4b4532ab367a6'
manifest=load(R/'rendered/media-manifest.json')
verified=load(R/'rendered/media-verification.json')
review=load(R/'review/final-rendered-audio-independent-review.json')
flags=load(R/'hearing-flags.json')
alignment=load(R/'alignment/alignment-report.json')
canonical=load(R/'canonical-map.json')
assert verified['passed'] is True and review['passed'] is True
assert review['sourceSha256']==SOURCE and not review.get('blockingFindings',[])
assert review['canonicalMapSha256']==sha(R/'canonical-map.json')
assert review['mediaManifestSha256']==sha(R/'rendered/media-manifest.json')
assert review['runtimeUpdatesSha256']==sha(R/'rendered/runtime-campaign-updates.json')
assert review['words']==363 and review['groups']==46
assert verified['sourceSha256']==SOURCE and manifest['source']['sha256']==SOURCE
assert canonical['counts']=={'scenes':6,'words':363,'groups':46,'levels':2}
assert len(manifest['clips'])==len(verified['clips'])==6
assert verified['orderedRuntimeWords']==363 and verified['orderedSentenceGroups']==46
assert verified['allOriginalSourceSamplesRetainedAtLeastOnce'] is True
assert verified['allRawAsrWordIntervalsProtected'] is True
assert alignment['independentOnly'] is True and not alignment['supplementalAcousticGroups']
assert alignment['wordCount']==363 and alignment['groupCount']==46
assert flags['sourceSha256']==SOURCE and flags['assistedWords']==0
paths=set()
for pattern in ['*.json','*.py','AUDIO-PREPARATION.md','alignment/*.json','alignment/*.log','tools/*.py','tools/*.diff','audio/*.py','audio/*.json','audio/*.diff','audio/*.log','audio/native-intake/*.json','source-review/*.py','source-review/*.json']:
 for p in R.glob(pattern):
  if p.name=='audio-artifacts.json' or 'transport' in p.name or p.name=='final-audio-input-independent-review.json':continue
  assert p.is_file() and not p.is_symlink();paths.add(p)
for name in ['rendered/media-manifest.json','rendered/media-verification.json','rendered/runtime-campaign-updates.json','user-supplied-text.txt','audio/source-lyrics-metadata.txt']:
 assert(R/name).is_file();paths.add(R/name)
for p in(R/'review').glob('*.json'):
 if p.name=='final-audio-input-independent-review.json':continue
 if any(word in p.name for word in ['audio','recognizer','hearing','pre-render']):paths.add(p)
raw=verified['rawAsrProtection'];assert raw['passed'] and raw['minimumRequiredGuardSamples']==16800
count=sum(model['positiveIntervals'] for model in raw['models'].values())
zero=sum(len(model['rawZeroDurationIntervalsPreserved']) for model in raw['models'].values())
assert count==719 and zero==4
assert len(alignment['modelGroupSelections'])==46
assert all(x['model'] in ['base.en','small.en'] for x in alignment['modelGroupSelections'])
assert flags['additionalRawAsrContextReview']['additionalRawObservations']==0
assert flags['supplementalAcousticAlignment'] is None
assert min(c['snrDb'] for c in verified['clips'])>=35
out={'state':'media-gates-passed-human-hearing-open','sourceSha256':SOURCE,'canonicalWords':363,'canonicalGroups':46,'mediaCount':6,'minimumSnrDb':min(c['snrDb'] for c in verified['clips']),'humanListeningClaim':False,'allRawOriginalPositiveAsrIntervalsProtected':True,'originalPositiveAsrIntervalCount':count,'rawZeroDurationEntriesPreserved':zero,'docsFiles':[{'path':str(p.relative_to(R)),'sha256':sha(p),'bytes':p.stat().st_size} for p in sorted(paths)],'independentAudioInputReviewPassed':True,'independentFinalAudioReviewSha256':sha(R/'review/final-rendered-audio-independent-review.json'),'allOriginalSourceFramesRetained':True,'allOriginalRawPositiveIntervalGuardsAtLeast350ms':True,'finalManifestSha256':sha(R/'rendered/media-manifest.json'),'personalHearingApproval':False,'independentOnlyAlignment':True,'originalIndependentGroups':46,'canonicalAssistedAcousticGroups':0,'canonicalAssistedAcousticWords':0,'actualAcousticMeasurements':0,'actualAdditionalAcousticMeasurements':0,'acousticMeasurementCountScope':'Additional canonical-assisted timing measurements; excludes the two original prompt-free recognitions','originalRawTranscriptSha256':flags['originalFullTranscriptSha256'],'hearingHints':{'unique':flags['uniqueGroupedHearingHints'],'mappedRows':flags['rawRecognitionEvidenceRows'],'bothModelsWordPositions':flags['bothModelsNonExactWordDifferences'],'additionalRawObservations':flags['additionalRawAsrContextReview']['additionalRawObservations'],'personalReviewRequired':True},'finalIndependentInputReviewExcludedToPreventCircularHash':True}
assert not(R/'audio-artifacts.json').exists(),'Never silently replace the frozen audio input inventory'
(R/'audio-artifacts.json').write_text(json.dumps(out,indent=2)+'\n')
print(json.dumps({'docsCount':len(out['docsFiles']),'audioArtifactsSha256':sha(R/'audio-artifacts.json'),'minimumSnrDb':out['minimumSnrDb']}))
