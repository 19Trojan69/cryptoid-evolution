#!/usr/bin/env python3
"""Render an explicitly reviewed source-frame plan to a private output directory.

No inference or source-boundary selection occurs here. The caller supplies the
reviewed plan, exact source identity, canonical snapshot and published campaign.
Only contiguous cuts, guarded squared outer fades and zero padding are allowed.
"""
from pathlib import Path
import argparse
import copy
import hashlib
import json
import math
import subprocess

import numpy as np

SOURCE_SHA = '22140014ff0c58f547e9b59977a6cb3280b12c9da78924b77856f191d91f70cb'
SOURCE_FRAMES = 11_616_000
SR, CH = 48_000, 2
EXPECTED_CONSTRAINTS = {'minSnrDb': 35, 'minFadeSamples': 14_400,
                        'minSpeechGuardSamples': 16_800,
                        'minOverlapSpeechGuardSamples': 2_400,
                        'minLeadSamples': 28_800, 'minTailSamples': 86_400}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan', type=Path, required=True)
    parser.add_argument('--source-identity', type=Path, required=True)
    parser.add_argument('--source', type=Path,
                        help='Portable original-source location; exact source SHA/PCM identity still required')
    parser.add_argument('--alignment', type=Path, required=True)
    parser.add_argument('--boundary-envelopes', type=Path, required=True)
    parser.add_argument('--canonical-map', type=Path, required=True)
    parser.add_argument('--campaign', type=Path, required=True)
    parser.add_argument('--ending-review', type=Path,
                        help='Portable ending evidence location; reviewed SHA/decision still required')
    parser.add_argument('--output', type=Path, required=True,
                        help='Private new output folder; media files go in its media subfolder')
    parser.add_argument('--wav-slate', action='append', type=int, default=[],
                        help='Explicit reviewed PCM16 fallback after measured MP3 failure')
    args = parser.parse_args()
    plan = json.loads(args.plan.read_bytes())
    identity = json.loads(args.source_identity.read_bytes())
    alignment = json.loads(args.alignment.read_bytes())
    canonical_map = json.loads(args.canonical_map.read_bytes())
    canonical = {s['sceneId']: s for s in canonical_map['scenes']}
    campaign = json.loads(args.campaign.read_bytes())
    assert plan['state'] == 'planned-not-rendered'
    assert plan['sampleRate'] == identity['sampleRate'] == SR
    assert plan['channels'] == identity['channels'] == CH and plan['rate'] == 1
    assert plan['constraints'] == EXPECTED_CONSTRAINTS
    assert plan['source']['sha256'] == identity['sha256'] == SOURCE_SHA
    assert plan['source']['decodedSamples'] == identity['decodedFrames'] == SOURCE_FRAMES
    assert plan['source']['libraryFileId'] == identity['libraryFileId']
    assert plan['alignmentSha256'] == sha(args.alignment)
    assert plan['boundaryEnvelopesSha256'] == sha(args.boundary_envelopes)
    envelopes = json.loads(args.boundary_envelopes.read_bytes())
    assert envelopes['sourceSha256'] == identity['sha256']
    ending_path = args.ending_review.resolve() if args.ending_review else Path(plan['endingReview']['path'])
    if not ending_path.is_absolute():
        ending_path = args.plan.resolve().parent/ending_path
    assert sha(ending_path) == plan['endingReview']['sha256']
    ending = json.loads(ending_path.read_bytes())
    assert ending['sourceSha256'] == identity['sha256']
    assert ending['decision'] == plan['endingReview']['decision']
    assert [c['slate'] for c in plan['clips']] == list(range(132, 144))
    assert len(set(args.wav_slate)) == len(args.wav_slate)
    assert set(args.wav_slate) <= set(range(132, 144))
    assert list(canonical) == [a['scene'] for a in alignment] == [c['scene'] for c in plan['clips']]
    assert canonical_map['counts']['words'] == sum(len(a['words']) for a in alignment) == 529
    assert canonical_map['counts']['groups'] == sum(len(c['timing']['groups']) for c in canonical.values()) == 58
    for scene in canonical:
        expected = canonical[scene]['timing']['groups']
        current = campaign[scene]['timing']['groups']
        assert [(g['kind'], [w['text'] for w in g['words']]) for g in expected] == [
            (g['kind'], [w['text'] for w in g['words']]) for g in current]
    source_path = args.source or Path(identity['sourcePath'])
    assert sha(source_path) == identity['sha256']
    decoded = subprocess.check_output(['ffmpeg', '-nostdin', '-v', 'error', '-i', str(source_path),
                                       '-map', '0:a:0', '-f', 'f32le', '-acodec', 'pcm_f32le',
                                       '-ar', str(SR), '-ac', str(CH), 'pipe:1'])
    assert hashlib.sha256(decoded).hexdigest() == identity['decodedFloat32leSha256']
    source = np.frombuffer(decoded, dtype='<f4').reshape(-1, CH)
    assert len(source) == identity['decodedFrames'] and np.isfinite(source).all()
    output = args.output.resolve()
    assert not output.exists(), f'Use a fresh private output directory: {output}'
    media = output/'media'
    media.mkdir(parents=True)
    manifest = {'schemaVersion': 1, 'sampleRate': SR, 'channels': CH, 'rate': 1,
                'source': {**plan['source'], 'decodedFloat32leSha256': identity['decodedFloat32leSha256']},
                'alignmentSha256': plan['alignmentSha256'],
                'boundaryEnvelopesSha256': plan['boundaryEnvelopesSha256'],
                'canonicalSnapshotSha256': sha(args.canonical_map),
                'planSha256': sha(args.plan), 'constraints': plan['constraints'],
                'endingReview': {k: v for k, v in plan['endingReview'].items() if k != 'path'},
                'musicOnlyOverlaps': plan['musicOnlyOverlaps'], 'clips': []}
    updates = {}
    for index, (planned, aligned) in enumerate(zip(plan['clips'], alignment)):
        clip = copy.deepcopy(planned)
        scene = clip['scene']
        start, end = clip['sourceStartSample'], clip['sourceEndSample']
        first, last = clip['firstSpeechSample'], clip['lastSpeechSample']
        guard_first, guard_last = clip['firstSpeechGuardSample'], clip['lastSpeechGuardSample']
        lead, tail = clip['leadPadSamples'], clip['tailPadSamples']
        fade_in, fade_out = clip['fadeInSamples'], clip['fadeOutSamples']
        assert 0 <= start <= first < last <= end <= len(source)
        assert start <= guard_first <= first < last <= guard_last <= end
        estimated = envelopes['scenes'][index]
        assert estimated['scene'] == scene
        assert guard_first == min(first, estimated['firstSpeechSample'])
        assert guard_last == max(last, estimated['lastSpeechSample'])
        assert fade_in >= 14_400 and guard_first-start-fade_in >= 16_800
        assert lead+guard_first-start >= 28_800 and end-guard_last+tail >= 86_400
        final = index == len(plan['clips'])-1
        natural = clip.get('endingTreatment') == 'preserve-original-natural-ending-without-added-fade'
        if natural:
            assert final and end == len(source) and fade_out == 0
            assert ending['decision'] == 'preserve-natural'
        else:
            assert fade_out >= 14_400
            assert end-fade_out-clip.get('reviewSpeechEndSample', guard_last) >= 16_800
        assert fade_in+fade_out <= end-start
        cut = source[start:end].copy()
        cut[:fade_in] *= (np.linspace(0, 1, fade_in, dtype=np.float64)**2)[:, None]
        if fade_out:
            cut[-fade_out:] *= (np.linspace(0, 1, fade_out, dtype=np.float64)[::-1]**2)[:, None]
        if natural:
            assert np.array_equal(cut[last-start:], source[last:end])
            clip['sourceTailPcmSha256'] = hashlib.sha256(
                np.ascontiguousarray(source[last:end], dtype='<f4').tobytes()).hexdigest()
        pcm = np.concatenate((np.zeros((lead, CH), dtype=np.float32), cut,
                              np.zeros((tail, CH), dtype=np.float32)))
        assert len(pcm) == clip['outputSamples']
        assert np.max(np.abs(pcm)) <= np.max(np.abs(source))
        pcm_bytes = np.ascontiguousarray(pcm, dtype='<f4').tobytes()
        wav = clip['slate'] in args.wav_slate
        path = Path(clip['path']).with_suffix('.wav' if wav else '.mp3')
        target = media/path.name
        codec = ['-codec:a', 'pcm_s16le'] if wav else ['-codec:a', 'libmp3lame', '-b:a', '320k', '-write_xing', '1']
        subprocess.run(['ffmpeg', '-nostdin', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR),
                        '-ac', str(CH), '-i', 'pipe:0', '-map_metadata', '-1', *codec, str(target)],
                       input=pcm_bytes, check=True)
        clip.update({'path': path.as_posix(), 'sha256': sha(target),
                     'expectedPcmSha256': hashlib.sha256(pcm_bytes).hexdigest(),
                     'peak': float(np.max(np.abs(pcm)))})
        if wav:
            clip.update({'codec': 'pcm_s16le', 'container': 'WAV',
                         'floatSourceToPcm16Quantization': True,
                         'codecSelectionReason': 'Explicit PCM16 fallback; verify against unchanged35dB SNR gate'})
            clip.pop('bitrate', None)
        manifest['clips'].append(clip)
        groups = copy.deepcopy(campaign[scene]['timing']['groups'])
        words = iter(aligned['words'])
        for group in groups:
            for word in group['words']:
                aw = next(words)
                assert word['text'] == aw['expected']
                word['start'] = round((round(aw['start']*SR)-start+lead)/SR, 6)
                word['end'] = round((round(aw['end']*SR)-start+lead)/SR, 6)
        assert next(words, None) is None
        updates[scene] = {'audio': path.relative_to('frontend/public/story').as_posix(),
                          'timing': {'duration': round(len(pcm)/SR, 6), 'groups': groups}}
        print(clip['slate'], scene, start/SR, end/SR, len(pcm)/SR, path.suffix, flush=True)
    for name, value in [('media-manifest.json', manifest), ('runtime-campaign-updates.json', updates)]:
        (output/name).write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n')
    print('Rendered private candidates; quality verification and personal hearing remain open', flush=True)


if __name__ == '__main__':
    main()

