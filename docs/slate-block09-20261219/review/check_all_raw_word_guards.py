"""Independent guard audit of every original recognizer word, including extras."""
from pathlib import Path
import datetime,hashlib,json,math

ROOT=Path(__file__).resolve().parent.parent
SR=48000
SOURCE='b902127fa7936590175f84708eead8afb6d3c968b74ae9f7addce773571b183c'
def read(p):return json.loads((ROOT/p).read_bytes())
def sha(p):return hashlib.sha256((ROOT/p).read_bytes()).hexdigest()
manifest=read('rendered/media-manifest.json')
envelopes=read('boundary-envelopes.json')
mapped=read('alignment/mapped-models.json')['models']
alignment=read('alignment/alignment.json')
selection=read('alignment/alignment-report.json')
flags=read('hearing-flags.json')
assert manifest['source']['sha256']==envelopes['sourceSha256']==flags['sourceSha256']==SOURCE
assert manifest['boundaryEnvelopesSha256']==sha('boundary-envelopes.json')
clips=manifest['clips'];by_scene={c['scene']:c for c in clips}
group_selections={(g['scene'],g['groupIndex']):g['model'] for g in selection['modelGroupSelections']}
flat_aligned=[w for s in alignment for w in s['words']]
assert len(flat_aligned)==634 and len(group_selections)==70
assert selection['supplementalAcousticGroups']==[] and selection['supplementalAcousticEvidenceSha256']=={}
counts={};invalid=[];minimums=[];extra_results=[]
for model in ('small.en','base.en'):
    transcript=read('transcript-'+model+'.json')
    assert transcript['sourceSha256']==SOURCE
    assert transcript['model']==model and transcript['initialPrompt'] is None and transcript['hotwords'] is None
    assert transcript['expectedTextSupplied'] is False and transcript['canonicalTextProvided'] is False
    assert transcript['wordTimestamps'] is True and transcript['vadFilter'] is False
    original=Path(__file__).resolve().parents[2]/'recovery/block08'/('transcript-'+model+'.json')
    prior=json.loads(original.read_bytes())
    assert transcript['revision']==prior['revision'] and transcript['modelFiles']==prior['modelFiles']
    words=[w for s in transcript['segments'] for w in s['words']]
    valid=[]
    for w in words:
        assert type(w['start']) in (int,float) and type(w['end']) in (int,float)
        assert math.isfinite(w['start']) and math.isfinite(w['end'])
        assert 0<=w['start']<=w['end']<=manifest['source']['decodedSamples']/SR
        if w['start']==w['end']:
            rows=[(i,v) for i,v in enumerate(mapped[model]) if v['start']==w['start'] and v['end']==w['end'] and v['word'].strip()==w['word'].strip()]
            assert len(rows)==1,(model,w,rows)
            index,v=rows[0];chosen=group_selections[(v['scene'],v['groupIndex'])]
            assert chosen!=model
            alternate=mapped[chosen][index];selected=flat_aligned[index]
            assert alternate['end']>alternate['start'] and alternate['start']==selected['start'] and alternate['end']==selected['end']
            assert alternate['expected']==v['expected']==selected['expected']
            invalid.append({'model':model,'originalRawWord':w,'canonicalWordIndex':index,'scene':v['scene'],'groupIndex':v['groupIndex'],'selectedIndependentWholeGroupModel':chosen,'positiveOriginalAlternate':alternate,'selectedCanonicalStart':selected['start'],'selectedCanonicalEnd':selected['end']})
            continue
        valid.append(w)
        first,last=round(w['start']*SR),round(w['end']*SR)
        owners=[c for c in clips if c['sourceStartSample']<=first and last<=c['sourceEndSample']]
        assert len(owners)==1,(model,w,[c['scene'] for c in owners])
        c=owners[0]
        assert c['firstSpeechGuardSample']<=first<last<=c['lastSpeechGuardSample'],(model,w,c['scene'],'raw speech outside conservative envelope')
        opening=first-(c['sourceStartSample']+c['fadeInSamples'])
        closing=(c['sourceEndSample']-c['fadeOutSamples'])-last
        assert opening>=16800 and closing>=16800,(model,w,c['scene'],opening,closing)
        minimums.append({'model':model,'word':w['word'].strip(),'scene':c['scene'],'openingGuardSamples':opening,'endingGuardSamples':closing})
        for overlap in manifest['musicOnlyOverlaps']:
            assert not (first<overlap['sourceEndSample'] and overlap['sourceStartSample']<last),(model,w,'music overlap intersects positive raw word')
    counts[model]={'rawWords':len(words),'positiveWords':len(valid),'zeroDurationWords':len(words)-len(valid),'originalTranscriptSha256':sha('transcript-'+model+'.json'),'modelRevision':transcript['revision']}
    for extra in flags['additionalRawAsrWords'][model]:
        assert extra in valid
        row=next(x for x in minimums if x['model']==model and x['word']==extra['word'].strip() and abs((extra['start']*SR)-(by_scene[x['scene']]['sourceStartSample']+by_scene[x['scene']]['fadeInSamples']+x['openingGuardSamples']))<.001)
        extra_results.append({'model':model,'originalRawWord':extra,'scene':row['scene'],'openingGuardSeconds':row['openingGuardSamples']/SR,'endingGuardSeconds':row['endingGuardSamples']/SR,'insideExactlyOneRetainedSourceClip':True,'fadeAndOverlapProtected':True})
assert len(invalid)==2 and len(extra_results)==6
assert len(flags['items'])==34 and len({v['canonicalWordIndex'] for v in flags['items']})==20 and len(flags['bothModelsNonExact'])==13
result={'reviewType':'independent-all-original-ASR-positive-word-guard-and-zero-time-audit','passed':True,'sourceSha256':SOURCE,'manifestSha256':sha('rendered/media-manifest.json'),'boundaryEnvelopesSha256':sha('boundary-envelopes.json'),'alignmentSha256':sha('alignment/alignment.json'),'allPositiveRawWordsInsideExactlyOneRetainedClip':True,'allPositiveRawWordsInsideConservativeEnvelopes':True,'allPositiveRawWordFadeGuardsAtLeast350ms':True,'allPositiveRawWordsOutsideMusicOverlap':True,'minimumOpeningGuardSeconds':min(x['openingGuardSamples'] for x in minimums)/SR,'minimumEndingGuardSeconds':min(x['endingGuardSamples'] for x in minimums)/SR,'models':counts,'originalZeroTimeWordsPreservedAndResolvedByOtherModelWholeGroup':invalid,'all6AdditionalOriginalRawWords':extra_results,'canonicalMismatchRows':34,'canonicalGroupedHints':20,'bothModelMismatchPriorityHints':13,'extraContextNotAdditionalUniqueCanonicalHints':True,'noCropsInterpolatedOrManualTimestampEvidence':True,'personalHearingClaim':False,'spokenTextEqualityClaim':False,'ASRTimesAreEstimates':True,'reviewedAtUtc':datetime.datetime.now(datetime.timezone.utc).isoformat()}
target=ROOT/'review/all-raw-word-guards-independent-review.json'
assert not target.exists(),'Keep actual observations; use a fresh report name'
target.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k not in ('originalZeroTimeWordsPreservedAndResolvedByOtherModelWholeGroup','all6AdditionalOriginalRawWords')}))
