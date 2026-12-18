#!/usr/bin/env python3
"""Reproduce the source-bound reviewed090/091 boundary refinement without rendering.

Only the two actually recognized Contact/confirmed words are replaced from the
fresh prompt-free crop. A VAD-backed conservative envelope is computed from an
explicit400ms stock-pad allowance plus one32ms frame of uncertainty. No planner
constraint is changed and original full transcripts/evidence remain untouched.
"""
from pathlib import Path
from decimal import Decimal
import copy
import hashlib
import json
import math
import re
import subprocess
import sys

WORK = Path(__file__).resolve().parents[1]
SR = 48000
MODELS = ('small.en', 'base.en')
SOURCE_SHA = '5c3182ad419f69c7f686172f2fc7734f9af3d79cffe6e43051f0d6e51a796ac2'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(path):
    return json.loads(path.read_bytes())


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n')


def norm(text):
    return re.sub('[^a-z0-9]', '', text.lower())


def main():
    crop_path = WORK/'boundary-090-091-crop.json'
    vad_path = WORK/'boundary-090-091-vad.json'
    crop, vad = load(crop_path), load(vad_path)
    assert crop['sourceSha256'] == vad['sourceSha256'] == SOURCE_SHA
    assert crop['expectedTextSupplied'] is False
    assert crop['initialPrompt'] is None and crop['hotwords'] is None
    assert vad['humanListeningClaim'] is False
    assert vad['packageDefaultSpeechPadMs'] == 400
    sensitive = [r for r in vad['results'] if r['threshold'] == .15]
    assert len(sensitive) == 1
    onset = min(Decimal(str(r['start'])) for r in sensitive[0]['nearBoundary'] if Decimal(str(r['start'])) > Decimal('79'))
    stock_pad = Decimal(vad['packageDefaultSpeechPadMs'])/1000
    frame_margin = Decimal('0.032')
    vad_bound = onset-stock_pad-frame_margin
    assert vad_bound == Decimal('80.080')
    crop_parts = {}
    for model in MODELS:
        words = crop['models'][model]
        index = [i for i, w in enumerate(words) if norm(w['word']) == 'contact']
        assert len(index) == 1
        part = words[index[0]:index[0]+2]
        assert [norm(w['word']) for w in part] == ['contact', 'confirmed']
        assert all(0 <= w['start'] < w['end'] for w in part)
        assert part[0]['end'] <= part[1]['start']
        crop_parts[model] = part
    first_crop = min(Decimal(str(crop_parts[m][0]['start'])) for m in MODELS)
    refined_first = min(vad_bound, first_crop)
    assert refined_first == Decimal('80.080')
    originals = {m: WORK/f'transcript-{m}.json' for m in MODELS}
    original_hashes = {m: sha(p) for m, p in originals.items()}
    provenance = {
        'method': 'source-bound-reviewed-independent-crop-and-conservative-vad-envelope',
        'sourceSha256': SOURCE_SHA,
        'originalTranscriptSha256': original_hashes,
        'freshIndependentCropSha256': sha(crop_path),
        'sensitiveVadEvidenceSha256': sha(vad_path),
        'recognitionTextInputs': None,
        'expectedTextSuppliedToRecognition': False,
        'independentRecognition': True,
        'wordInterpolation': False,
        'originalFullTranscriptsUnchanged': True,
        'boundaryRule': {
            'formula': 'min(fresh_crop_model_starts, sensitive_vad_onset - package_default_speech_pad - one_vad_frame_uncertainty)',
            'freshCropStartsSeconds': {m: crop_parts[m][0]['start'] for m in MODELS},
            'sensitiveVadThreshold': .15,
            'sensitiveVadOnsetSeconds': float(onset),
            'stockSpeechPadAllowanceSeconds': float(stock_pad),
            'oneFrameUncertaintySeconds': float(frame_margin),
            'vadBackedConservativeBoundSeconds': float(vad_bound),
            'selectedConservativeBoundSeconds': float(refined_first),
            'gateTargetingUsed': False,
        },
        'humanListeningClaim': False,
    }
    output = WORK/'derived-refined-transcripts'
    output.mkdir(exist_ok=True)
    changes = {}
    for model in MODELS:
        transcript = copy.deepcopy(load(originals[model]))
        assert transcript['sourceSha256'] == SOURCE_SHA
        assert transcript['initialPrompt'] is None and transcript['hotwords'] is None
        assert transcript['expectedTextSupplied'] is False and transcript['independent'] is True
        found = []
        for si, segment in enumerate(transcript['segments']):
            for wi, word in enumerate(segment['words']):
                if norm(word['word']) == 'contact' and 79 < word['start'] < 82:
                    found.append((si, wi))
        assert len(found) == 1
        si, wi = found[0]
        segment = transcript['segments'][si]
        before = copy.deepcopy(segment['words'][wi:wi+2])
        assert [norm(w['word']) for w in before] == ['contact', 'confirmed']
        assert wi == 0 and len(segment['words']) == 2
        after = copy.deepcopy(crop_parts[model])
        segment['words'][wi:wi+2] = after
        # Segment envelope is recomputed directly from those two actual crop words.
        # All other segment/inference metadata remains from the original full run.
        segment_before = {'start': segment['start'], 'end': segment['end']}
        segment['start'], segment['end'] = after[0]['start'], after[-1]['end']
        changes[model] = {'segmentIndex': si, 'wordIndices': [wi, wi+1], 'before': before,
                          'after': after, 'segmentEnvelopeBefore': segment_before,
                          'segmentEnvelopeAfter': {'start': segment['start'], 'end': segment['end']}}
        transcript['derivedCompositeTranscript'] = True
        transcript['boundaryRefinementProvenance'] = {
            **provenance, 'thisModel': model,
            'replacedWordsOnly': ['Contact', 'confirmed.'],
            'changedWordTimestamps': changes[model],
            'segmentMetadataNote': 'Only word entries and their containing segment start/end envelope are derived from the fresh crop. Other segment metrics/tokens/seek are retained original full-run metadata.',
        }
        save(output/f'transcript-{model}.json', transcript)
    assert {m: sha(p) for m, p in originals.items()} == original_hashes
    save(output/'refinement-provenance.json', {**provenance, 'changes': changes,
                                              'derivedTranscriptSha256': {m: sha(output/f'transcript-{m}.json') for m in MODELS}})
    alignment_output = WORK/'alignment-refined'
    subprocess.run([sys.executable, str(WORK/'tools/align_source.py'), '--canonical-map', str(WORK/'canonical-map.json'),
                    '--transcripts', str(output), '--output', str(alignment_output), '--source-sha256', SOURCE_SHA,
                    '--first-level', '30', '--last-level', '34', '--first-slate', '87', '--word-count', '623', '--group-count', '73'], check=True)
    alignment = load(alignment_output/'alignment.json')
    mapped_path = alignment_output/'mapped-models.json'
    mapped = load(mapped_path)
    original_envelopes_path = WORK/'boundary-envelopes.json'
    original_envelopes = load(original_envelopes_path)
    old_by_scene = {s['scene']: s for s in original_envelopes['scenes']}
    scenes = []
    for a in alignment:
        endpoints = []
        for model, words in mapped['models'].items():
            part = [v for v in words if v['scene'] == a['scene']]
            valid = [v for v in part if type(v.get('start')) in (int, float) and type(v.get('end')) in (int, float)
                     and math.isfinite(v['start']) and math.isfinite(v['end']) and v['end'] > v['start']]
            assert valid
            first, last = min(valid, key=lambda v: v['start']), max(valid, key=lambda v: v['end'])
            endpoints.append({'model': model, 'firstSpeechSample': round(first['start']*SR),
                              'lastSpeechSample': round(last['end']*SR), 'firstRecognizedWord': first['word'],
                              'lastRecognizedWord': last['word'], 'firstExpectedToken': first['expected'],
                              'lastExpectedToken': last['expected'], 'positiveMappedWords': len(valid),
                              'excludedInvalidOrUnrecognizedWords': len(part)-len(valid),
                              'firstMapping': first['mapping'], 'lastMapping': last['mapping']})
        first = min(v['firstSpeechSample'] for v in endpoints)
        last = max(v['lastSpeechSample'] for v in endpoints)
        old = old_by_scene[a['scene']]
        entry = {'scene': a['scene'], 'slate': a['slate'], 'firstSpeechSample': first, 'lastSpeechSample': last,
                 'modelEndpoints': endpoints, 'selection': 'union-of-positive-independent-model-word-intervals'}
        if a['scene'] == 'dravosk':
            entry['firstSpeechSample'] = min(first, int(refined_first*SR))
            entry['selection'] = 'quellgebundene reviewed/refined Grenze'
            entry['reviewedRefinement'] = {
                **provenance, 'originalFullSourceEnvelope': old,
                'originalFullSourceFirstSeconds': old['firstSpeechSample']/SR,
                'rejectedOriginalEstimateSeconds': 79.94,
                'freshCropModelUnionFirstSeconds': first/SR,
                'finalConservativeRefinedFirstSeconds': entry['firstSpeechSample']/SR,
                'reason': 'The original full-source Contact estimates disagree and include one zero-duration word. Two fresh prompt-free crop recognitions yield positive Contact/confirmed intervals. Sensitive VAD onset with an explicit400ms package-pad allowance and32ms frame uncertainty supplies an earlier conservative bound than either fresh crop. The original79.94s estimate is retained as evidence but superseded for this reviewed boundary only.',
            }
            assert entry['firstSpeechSample'] == 3_843_840
            assert last == old['lastSpeechSample']
        else:
            assert entry == old, ('Unaffected scene envelope changed', a['scene'])
        scenes.append(entry)
    env_path = WORK/'boundary-envelopes-refined.json'
    envelopes = {
        **{k: copy.deepcopy(v) for k, v in original_envelopes.items() if k != 'scenes'},
        'transcriptSha256': mapped['transcriptSha256'],
        'mappedModelsSha256': sha(mapped_path), 'scenes': scenes,
        'originalUnrefinedEnvelopesSha256': sha(original_envelopes_path),
        'refinementProvenanceSha256': sha(output/'refinement-provenance.json'),
        'method': 'Unchanged union of positive finite mapped independent model word intervals for fourteen scenes. Only Dravosk opening uses the source-bound reviewed/refined boundary recorded on that scene, from actual fresh crop words and a conservative speech-sensitive VAD rule. No word timing is guessed or interpolated.',
    }
    save(env_path, envelopes)
    ending = copy.deepcopy(load(WORK/'ending-review.json'))
    assert ending['sourceSha256'] == SOURCE_SHA
    assert ending['conservativeLastSpeechSample'] == scenes[-1]['lastSpeechSample']
    ending['alignmentSha256'] = sha(alignment_output/'alignment.json')
    ending['boundaryEnvelopesSha256'] = sha(env_path)
    ending['transcriptSha256'] = mapped['transcriptSha256']
    ending['originalEndingReviewSha256'] = sha(WORK/'ending-review.json')
    ending['boundaryRefinementProvenanceSha256'] = sha(output/'refinement-provenance.json')
    ending['bindingUpdateNote'] = 'Only timing-evidence identities are updated for the reviewed090/091 opening refinement. Final scene words,278.88s conservative speech ending, source PCM/tail measurements, complete285.12s retention and guarded600ms final fade are unchanged.'
    ending_path = WORK/'ending-review-refined.json'
    save(ending_path, ending)
    subprocess.run([sys.executable, str(WORK/'tools/plan_intervals.py'), '--alignment', str(alignment_output/'alignment.json'),
                    '--boundary-envelopes', str(env_path), '--source-sha256', SOURCE_SHA, '--source-frames', '13685760',
                    '--source-library-file-id', 'libfile_fde3_f-613ca1f26c04819183c4993732a3b4ab_e76b4b11a1a88191b2113517a34693a1',
                    '--source-filename', 'Block 07 - Level 30-34 - Slates 087-101.mp3', '--asset-directory', 'suno-block07-20261218',
                    '--ending-treatment', 'guarded-fade', '--ending-review', str(ending_path), '--output', str(WORK/'plan-refined.json')], check=True)
    assert {m: sha(p) for m, p in originals.items()} == original_hashes
    print('Refined source-bound evidence and unchanged-gate plan created. No rendering performed.')


if __name__ == '__main__':
    main()
