#!/usr/bin/env python3
from pathlib import Path
import copy,hashlib,json
r=Path(__file__).resolve().parents[1]
out=r/'derived-refined-transcripts';out.mkdir(exist_ok=True)
load=lambda p:json.loads(p.read_bytes())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
proof=load(r/'zero-duration-refinement.json');crop_path=r/'crop-small.en-160.0-172.0.json'
assert sha(crop_path)==proof['freshCropSha256']
crop=load(crop_path);assert crop['independentRecognition'] and not crop['canonicalTextProvided'] and not crop['expectedTextSupplied']
assert crop['sourceSha256']==proof['sourceSha256'] and crop['initialPrompt'] is None and crop['hotwords'] is None
actual=[w for s in crop['segments'] for w in s['words'] if w==proof['after']]
assert len(actual)==1 and actual[0]['start']<actual[0]['end']
p=r/'transcript-small.en.json';assert sha(p)==proof['originalTranscriptSha256']
d=load(p);si,wi=proof['segmentIndex'],proof['wordIndex'];assert d['segments'][si]['words'][wi]==proof['before']
d['segments'][si]['words'][wi]=copy.deepcopy(proof['after'])
d['derivedCompositeTranscript']=True
historical_proof=copy.deepcopy(proof)
historical_proof.pop('derivedTranscriptSha256',None);historical_proof.pop('containingSegmentMetadataNote',None)
d['zeroDurationRefinementProvenance']=historical_proof
(out/'transcript-small.en.json').write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n')
(out/'transcript-base.en.json').write_bytes((r/'transcript-base.en.json').read_bytes())
assert {m:sha(out/f'transcript-{m}.json') for m in ('small.en','base.en')}==proof['derivedTranscriptSha256']
print('Reproduced exact derived transcript bytes; original full transcripts unchanged.')
