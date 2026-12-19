"""Audit recorded ASR/model/input/native-path evidence; performs no model inference."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=Path,default=Path(__file__).resolve().parent);a=p.parse_args();root=a.root
sha=lambda b:hashlib.sha256(b).hexdigest()
manifest=json.loads((root/'evidence-manifest.json').read_text())
for f in manifest['files']:
 content=(root/f['path']).read_bytes();assert len(content)==f['bytes'] and sha(content)==f['sha256'],f['path']
source=json.loads((root/'source-identity.json').read_text());assert source['sha256']==manifest['sourceSha256']
raws=sorted(root.glob('transcript-*.json'));assert len(raws)==5
for f in raws:
 raw=json.loads(f.read_text());assert raw['sourceSha256']==source['sha256'];assert raw['independent'] and not raw['canonicalTextProvided'] and not raw['expectedTextSupplied'];assert raw['initialPrompt'] is None and raw['hotwords'] is None
 words=[w for s in raw['segments'] for w in s['words']];assert all(0<=w['start']<=w['end']<=source['decodedDurationSeconds'] for w in words)
 if 'window' in raw:
  offset=raw['window']['globalOffsetSeconds'];assert offset==raw['window']['startSourceSample']/48000
  for local,glob in zip(raw['localSegments'],raw['segments']):
   for l,g in zip(local['words'],glob['words']):assert g['word']==l['word'] and g['start']==l['start']+offset and g['end']==l['end']+offset
proofs=json.loads((root/'acoustic-feature-proof.json').read_text())['files']
for f in sorted(root.glob('alignment-canonical-*.json')):
 art=json.loads(f.read_text());prov=art['provenance'];kind='context' if 'context' in f.name else 'bare';proof=proofs[1 if kind=='context' else 0]
 assert art['sourceSha256']==source['sha256'] and art['canonicalTextProvided'] and not art['independentRecognition'] and not art['arbitraryInterpolation'];assert all(art['validation'].values())
 script='align_canonical_group.py' if kind=='context' else 'align_canonical_group-bare-used.py';assert sha((root/'scripts-used'/script).read_bytes())==prov['scriptSha256']
 with np.load(root/proof['file'],allow_pickle=False) as arrays:
  assert sha(arrays['features'].tobytes())==prov['features']['sha256'];assert sha(arrays['encoder_input'].tobytes())==prov['features']['encoderInputSha256']
 assert prov['nativeAlignmentPath'] and prov['nativeTextTokenProbabilities'] and not prov['alignmentConfig']['recognitionGenerateCalled'] and not prov['alignmentConfig']['durationHeuristicsUsed']
 expected=[w['expected'] for w in art['words']];merged=[w for w in prov['mergedLocalWords'] if w['word']]
 positions=[i for i in range(len(merged)-len(expected)+1) if [w['word'].strip() for w in merged[i:i+len(expected)]]==expected];assert len(positions)==1
 local=merged[positions[0]:positions[0]+len(expected)]
 for l,g in zip(local,art['words']):assert g['start']==l['start']+prov['globalOffsetSeconds'] and g['end']==l['end']+prov['globalOffsetSeconds']
print(json.dumps({'ok':True,'manifestFiles':len(manifest['files']),'independentRawRuns':len(raws),'canonicalAssistedNativeAcousticRuns':4,'modelInferencePerformed':False}))
