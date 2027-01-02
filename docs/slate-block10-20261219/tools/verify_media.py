#!/usr/bin/env python3
"""Verify private Block10 outputs against actual source and canonical evidence.

Read-only apart from the requested JSON report. This does not establish personal
hearing approval, browser playback or native-device acceptance.
"""
from pathlib import Path
import argparse
import hashlib
import json
import math
import subprocess
import sys

import numpy as np

SR, CH = 48_000, 2
SOURCE_SHA = '22140014ff0c58f547e9b59977a6cb3280b12c9da78924b77856f191d91f70cb'
SOURCE_FRAMES = 11_616_000
CONSTRAINTS = {'minSnrDb': 35, 'minFadeSamples': 14_400,
               'minSpeechGuardSamples': 16_800, 'minOverlapSpeechGuardSamples': 2_400,
               'minLeadSamples': 28_800, 'minTailSamples': 86_400}


def require(value, message):
    if not value:
        raise ValueError(message)


def sha(value):
    return hashlib.sha256(value).hexdigest()


def pcm_bytes(value):
    return np.ascontiguousarray(value, dtype='<f4').tobytes()


def decode(path):
    raw = subprocess.check_output(['ffmpeg', '-nostdin', '-v', 'error', '-i', str(path),
                                   '-map', '0:a:0', '-f', 'f32le', '-acodec', 'pcm_f32le',
                                   '-ar', str(SR), '-ac', str(CH), 'pipe:1'])
    require(len(raw) % (4*CH) == 0, 'Incomplete decoded stereo frame')
    pcm = np.frombuffer(raw, dtype='<f4').reshape(-1, CH)
    require(len(pcm) > 0 and np.isfinite(pcm).all(), 'Empty or non-finite PCM')
    return pcm


def probe(path):
    return json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams',
                                               '-show_format', '-of', 'json', str(path)]))


def integer(clip, key):
    value = clip[key]
    require(type(value) is int and value >= 0, f'{key} is not a non-negative integer')
    return value


def coverage(clips, frames):
    previous = None
    retained, overlaps = 0, []
    for clip in clips:
        start, end = integer(clip, 'sourceStartSample'), integer(clip, 'sourceEndSample')
        first, last = integer(clip, 'firstSpeechSample'), integer(clip, 'lastSpeechSample')
        guard_first, guard_last = integer(clip, 'firstSpeechGuardSample'), integer(clip, 'lastSpeechGuardSample')
        require(0 <= start <= first < last <= end <= frames, 'Speech outside retained interval')
        require(start <= guard_first <= first < last <= guard_last <= end, 'Conservative speech envelope differs')
        if previous is None:
            require(start == 0, 'Complete source beginning must be retained')
        else:
            ps, pe, pl, pn = previous
            require(start > ps and end > pe, 'Repeated, reversed or reordered intervals')
            require(start <= pe, 'Source frames omitted between clips')
            require(guard_first > pl, 'Conservative speech envelopes reversed or overlapping')
            if start < pe:
                require(start >= pl+2_400 and pe <= guard_first-2_400,
                        'Duplicated interval reaches adjacent estimated speech guard')
                overlaps.append({'previousScene': pn, 'currentScene': clip['scene'],
                                 'sourceStartSample': start, 'sourceEndSample': pe,
                                 'duplicatedMusicSamples': pe-start,
                                 'duplicatedMusicSeconds': (pe-start)/SR,
                                 'afterPreviousSpeechSeconds': (start-pl)/SR,
                                 'beforeCurrentSpeechSeconds': (guard_first-pe)/SR,
                                 'classification': 'aligned-non-speech-music-only'})
        retained += end-start
        previous = (start, end, guard_last, clip['scene'])
    require(previous is not None and previous[1] == frames, 'Complete source ending omitted')
    duplicated = sum(o['duplicatedMusicSamples'] for o in overlaps)
    require(retained == frames+duplicated, 'Source coverage or overlap accounting differs')
    return {'allOriginalSourceSamplesRetainedAtLeastOnce': True,
            'allAlignedSpeechIntervalsRetainedExactlyOnce': True,
            'originalSourceSamples': frames,
            'retainedSourceSamplesIncludingMusicOverlap': retained,
            'duplicatedMusicSamples': duplicated, 'minimumOverlapSpeechGuardSeconds': .05,
            'musicOnlyOverlaps': overlaps}


def verify_raw_asr_guards(clips, transcript_directory):
    """Audit every original positive ASR interval, including unmatched fragments.

    This independently reads original recognizer streams, never the DP-selected
    canonical word list. A raw word must be complete in exactly one retained
    clip and keep the unchanged350ms distance from either nonzero outer fade.
    """
    models = {}
    for model in ('small.en', 'base.en'):
        path = transcript_directory/f'transcript-{model}.json'
        raw = path.read_bytes()
        transcript = json.loads(raw)
        require(transcript['sourceSha256'] == SOURCE_SHA, 'Raw ASR source differs')
        require(transcript['initialPrompt'] is None and transcript['hotwords'] is None and
                transcript['expectedTextSupplied'] is False, 'Raw ASR was prompted with canonical text')
        observations, zero = [], []
        for index, word in enumerate(w for segment in transcript['segments'] for w in segment['words']):
            require(all(type(word[k]) in (int, float) and math.isfinite(word[k]) for k in ('start', 'end')),
                    'Invalid raw ASR interval')
            require(0 <= word['start'] <= word['end'] <= SOURCE_FRAMES/SR,
                    'Raw ASR interval outside complete source')
            if word['end'] == word['start']:
                zero.append({'rawWordIndex':index, **word})
                continue
            first, last = round(word['start']*SR), round(word['end']*SR)
            require(first < last, 'Positive raw ASR interval collapsed to zero samples')
            owners = [clip for clip in clips if clip['sourceStartSample'] <= first and
                      last <= clip['sourceEndSample']]
            require(len(owners) == 1, f'Raw ASR interval omitted, split or duplicated: {model}/{index}')
            clip = owners[0]
            opening = first-clip['sourceStartSample']-clip['fadeInSamples']
            ending = clip['sourceEndSample']-clip['fadeOutSamples']-last
            require(opening >= 16_800,
                    f'Raw ASR opening guard below350ms: {model}/{index} {word["word"]} {opening/SR:.6f}s')
            require(clip['fadeOutSamples'] == 0 or ending >= 16_800,
                    f'Raw ASR ending guard below350ms: {model}/{index} {word["word"]} {ending/SR:.6f}s')
            require(clip['firstSpeechGuardSample'] <= first and last <= clip['lastSpeechGuardSample'],
                    f'Conservative envelope omits a raw original ASR interval: {model}/{index}')
            observations.append({'rawWordIndex':index, 'word':word['word'], 'scene':clip['scene'],
                                 'slate':clip['slate'], 'sourceStartSample':first, 'sourceEndSample':last,
                                 'openingGuardSamples':opening,
                                 'endingGuardSamples':ending if clip['fadeOutSamples'] else None})
        require(observations, 'No raw positive ASR intervals')
        models[model] = {'transcriptSha256':sha(raw), 'positiveIntervals':len(observations),
                         'rawZeroDurationIntervalsPreserved':zero, 'checks':observations}
    return {'passed':True, 'minimumRequiredGuardSamples':16_800,
            'everyOriginalPositiveIntervalRetainedInExactlyOneClip':True,
            'everyOriginalPositiveIntervalInsideConservativeSpeechEnvelope':True,
            'noOriginalPositiveIntervalIntersectsFadeOrDuplicatedMusic':True,
            'allOriginalPositiveIntervalsHaveAtLeast350msFadeGuard':True,
            'models':models}


def reconstruct(source, clip, final, ending_review):
    values = {key: integer(clip, key) for key in ('sourceStartSample', 'sourceEndSample',
              'leadPadSamples', 'tailPadSamples', 'fadeInSamples', 'fadeOutSamples',
              'firstSpeechSample', 'lastSpeechSample', 'outputSamples')}
    start, end = values['sourceStartSample'], values['sourceEndSample']
    first, last = values['firstSpeechSample'], values['lastSpeechSample']
    guard_first, guard_last = integer(clip, 'firstSpeechGuardSample'), integer(clip, 'lastSpeechGuardSample')
    lead, tail = values['leadPadSamples'], values['tailPadSamples']
    fi, fo = values['fadeInSamples'], values['fadeOutSamples']
    review_last = clip.get('reviewSpeechEndSample', guard_last)
    require(type(review_last) is int and guard_last <= review_last <= end, 'Invalid noncanonical review endpoint')
    require(0 <= start <= first < last <= end <= len(source), 'Invalid source interval')
    require(start <= guard_first <= first < last <= guard_last <= end, 'Conservative speech envelope differs')
    require(fi >= 14_400 and guard_first-start-fi >= 16_800, 'Opening fade or speech guard failed')
    require(fi+fo <= end-start, 'Fades overlap')
    require(lead+guard_first-start >= 28_800, 'Lead-in shorter than0.6seconds')
    require(end-review_last+tail >= 86_400, 'Canonical/review ending tail shorter than1.8seconds')
    natural = clip.get('endingTreatment') == 'preserve-original-natural-ending-without-added-fade'
    if natural:
        require(final and end == len(source) == SOURCE_FRAMES and fo == 0,
                'Only complete reviewed final source ending may omit added fade')
        require(ending_review['decision'] == 'preserve-natural', 'Missing fresh natural-ending decision')
        require(clip.get('completeSourceEndingRetained') is True, 'Final source retention missing')
        require(clip['sourceTailPcmSha256'] == sha(pcm_bytes(source[last:end])), 'Final tail PCM hash differs')
    else:
        require(fo >= 14_400 and end-fo-review_last >= 16_800, 'Ending fade or speech guard failed')
        if final:
            require(ending_review['decision'] == 'guarded-fade', 'Ending decision differs from transform')
    require(values['outputSamples'] == lead+end-start+tail, 'Output sample count implies rate/coverage change')
    cut = source[start:end].copy()
    cut[:fi] *= (np.linspace(0.0, 1.0, fi, dtype=np.float64)**2)[:, None]
    if fo:
        cut[-fo:] *= (np.linspace(0.0, 1.0, fo, dtype=np.float64)[::-1]**2)[:, None]
    if natural:
        require(np.array_equal(cut[last-start:], source[last:end]), 'Added fade/gain touched full source tail')
    expected = np.concatenate((np.zeros((lead, CH), dtype=np.float32), cut,
                               np.zeros((tail, CH), dtype=np.float32)))
    require(sha(pcm_bytes(expected)) == clip['expectedPcmSha256'], 'Pre-encode float32 PCM hash differs')
    return expected, {'sourceStartSample': start, 'sourceEndSample': end,
                      'retainedSourceSamples': end-start, 'outputSamples': len(expected),
                      'timeScale': 1, 'leadToSpeechSeconds': (lead+first-start)/SR,
                      'tailAfterSpeechSeconds': (end-last+tail)/SR,
                      'openingSpeechGuardSeconds': (guard_first-start-fi)/SR,
                      'endingSpeechGuardSeconds': None if natural else (end-fo-review_last)/SR,
                      'endingTreatment': clip.get('endingTreatment', 'guarded-squared-fade'),
                      'originalFinalTailUnattenuated': natural,
                      'expectedPcmSha256': clip['expectedPcmSha256']}


def verify(args):
    identity = json.loads(args.source_identity.read_bytes())
    manifest = json.loads(args.manifest.read_bytes())
    alignment_bytes = args.alignment.read_bytes()
    alignment = json.loads(alignment_bytes)
    envelope_bytes = args.boundary_envelopes.read_bytes()
    envelopes = json.loads(envelope_bytes)
    require(envelopes['sourceSha256'] == SOURCE_SHA, 'Conservative envelope source differs')
    require(manifest['boundaryEnvelopesSha256'] == sha(envelope_bytes), 'Conservative envelope file differs')
    canonical_bytes = args.canonical_map.read_bytes()
    canonical_map = json.loads(canonical_bytes)
    canonical = {s['sceneId']: s for s in canonical_map['scenes']}
    updates = json.loads(args.updates.read_bytes())
    ending_bytes = args.ending_review.read_bytes()
    ending = json.loads(ending_bytes)
    require(manifest['source']['sha256'] == identity['sha256'] == SOURCE_SHA, 'Source identity differs')
    require(manifest['source']['decodedSamples'] == identity['decodedFrames'] == SOURCE_FRAMES,
            'Source sample count differs')
    require(manifest['source']['libraryFileId'] == identity['libraryFileId'], 'Source Library identity differs')
    require(manifest['sampleRate'] == identity['sampleRate'] == SR and
            manifest['channels'] == identity['channels'] == CH and manifest['rate'] == 1,
            'Original48kHz stereo rate1required')
    require(manifest['constraints'] == CONSTRAINTS, 'Required quality/transform constraints changed')
    require(manifest['alignmentSha256'] == sha(alignment_bytes), 'Alignment identity differs')
    require(manifest['canonicalSnapshotSha256'] == sha(canonical_bytes), 'Canonical snapshot identity differs')
    require(manifest['endingReview']['sha256'] == sha(ending_bytes), 'Fresh ending review identity differs')
    require(ending['sourceSha256'] == SOURCE_SHA and
            ending['decision'] == manifest['endingReview']['decision'], 'Ending review source/decision differs')
    clips = manifest['clips']
    scenes = list(canonical)
    require(len(scenes) == len(clips) == len(alignment) == len(updates) == 12, 'Require12distinct scenes')
    require([c['scene'] for c in clips] == [a['scene'] for a in alignment] == list(updates) == scenes,
            'Scene membership or original order changed')
    require([c['slate'] for c in clips] == [a['slate'] for a in alignment] == list(range(132, 144)),
            'Slates132–143required')
    require(len({c['path'] for c in clips}) == 12, 'Distinct outputs required')
    require({p.name for p in args.media_directory.iterdir() if p.is_file()} ==
            {Path(c['path']).name for c in clips}, 'Media directory must contain exactly12finaloutputs')
    source_path = args.source or Path(identity['sourcePath'])
    require(sha(source_path.read_bytes()) == SOURCE_SHA, 'Original file hash differs')
    source_probe = probe(source_path)
    stream = next(s for s in source_probe['streams'] if s['codec_type'] == 'audio')
    require(int(stream['sample_rate']) == SR and stream['channels'] == CH, 'Original source format differs')
    source = decode(source_path)
    require(len(source) == SOURCE_FRAMES and sha(pcm_bytes(source)) == identity['decodedFloat32leSha256'],
            'Original decoded frames/PCM identity differs')
    result = coverage(clips, len(source))
    raw_protection = verify_raw_asr_guards(clips, args.canonical_map.resolve().parent)
    require(result['musicOnlyOverlaps'] == manifest['musicOnlyOverlaps'], 'Declared overlaps differ from measured')
    ordered_words, groups, cases = [], 0, []
    for index, (clip, aligned) in enumerate(zip(clips, alignment)):
        scene = clip['scene']
        envelope = envelopes['scenes'][index]
        require(envelope['scene'] == scene and
                clip['firstSpeechGuardSample'] == min(clip['firstSpeechSample'], envelope['firstSpeechSample']) and
                clip['lastSpeechGuardSample'] == max(clip['lastSpeechSample'], envelope['lastSpeechSample']),
                'Manifest guards differ from both-model conservative envelope')
        cg = canonical[scene]['timing']['groups']
        ug = updates[scene]['timing']['groups']
        require([(g['kind'], [w['text'] for w in g['words']]) for g in cg] ==
                [(g['kind'], [w['text'] for w in g['words']]) for g in ug], 'Canonical text/group structure changed')
        words = [w for g in ug for w in g['words']]
        require(len(words) == len(aligned['words']), 'Alignment token count differs')
        require(clip['firstSpeechSample'] == round(aligned['words'][0]['start']*SR) and
                clip['lastSpeechSample'] == round(aligned['words'][-1]['end']*SR), 'Speech endpoints differ')
        require('frontend/public/story/'+updates[scene]['audio'] == clip['path'], 'Runtime audio path differs')
        duration = updates[scene]['timing']['duration']
        require(duration == round(clip['outputSamples']/SR, 6), 'Runtime duration differs')
        previous_end = 0
        for word, aw in zip(words, aligned['words']):
            require(word['text'] == aw['expected'], 'Canonical token differs from alignment')
            for boundary in ('start', 'end'):
                value = aw[boundary]
                require(type(value) in (int, float) and math.isfinite(value), 'Invalid source word time')
                expected = round((round(value*SR)-clip['sourceStartSample']+clip['leadPadSamples'])/SR, 6)
                require(word[boundary] == expected, 'Runtime word time differs from source integer sample')
            require(0 <= word['start'] < word['end'] <= duration and word['start'] >= previous_end,
                    'Invalid/reversed/overlapping runtime word')
            previous_end = word['end']
            ordered_words.append(word['text'])
        groups += len(ug)
        case = {'scene': scene, 'path': clip['path'], 'sha256': clip['sha256'], 'passed': False}
        cases.append(case)
        try:
            require(clip['rate'] == 1, 'Clip playback rate differs')
            output = args.media_directory/Path(clip['path']).name
            require(sha(output.read_bytes()) == clip['sha256'], 'Output bytes differ')
            output_stream = next(s for s in probe(output)['streams'] if s['codec_type'] == 'audio')
            require(int(output_stream['sample_rate']) == SR and output_stream['channels'] == CH,
                    'Output sample rate/channels differ')
            required_codec = 'pcm_s16le' if output.suffix == '.wav' else 'mp3'
            require(output.suffix in ('.wav', '.mp3') and output_stream['codec_name'] == required_codec,
                    'Unexpected output codec/container')
            if required_codec == 'pcm_s16le':
                require(clip.get('floatSourceToPcm16Quantization') is True, 'PCM16 quantization not recorded')
            expected, detail = reconstruct(source, clip, index == 11, ending)
            case.update(detail)
            actual = decode(output)
            require(actual.shape == expected.shape, 'Decoded output sample shape differs')
            signal = float(np.sum(expected.astype(np.float64)**2))
            noise = float(np.sum((actual.astype(np.float64)-expected.astype(np.float64))**2))
            require(signal > 0, 'Expected output is silent')
            snr = math.inf if noise == 0 else 10*math.log10(signal/noise)
            case.update({'snrDb': None if math.isinf(snr) else round(snr, 6),
                         'noiseIsZero': noise == 0, 'codec': required_codec,
                         'decodedSampleCountMatches': True})
            require(snr >= 35, f'Encoded audio SNR{snr:.6f}dBbelow unchanged35dBgate')
            case['passed'] = True
        except (KeyError, OSError, ValueError, TypeError, subprocess.CalledProcessError) as error:
            case['error'] = str(error)
    require(len(ordered_words) == 529 and groups == 58, 'Expected529canonical tokens/58groups')
    lyrics = source_probe['format'].get('tags', {}).get('lyrics-eng')
    require(isinstance(lyrics, str) and ' '.join(lyrics.split()) == ' '.join(ordered_words),
            'Embedded full lyrics evidence differs from unchanged canonical text')
    result.update({'schemaVersion': 1, 'sourceSha256': SOURCE_SHA, 'sampleRate': SR, 'channels': CH,
                   'rate': 1, 'minimumSnrDb': 35, 'orderedRuntimeWords': 529,
                   'orderedSentenceGroups': 58, 'originalLyricsMetadataMatches': True,
                   'allWordsWithinCompleteAudio': True,
                   'speechEndpointsMatchSourceSampleAlignment': True,
                   'allWordTextAndSampleTimesMatchSourceAlignment': True,
                   'preEncodePcmEquality': all(c.get('expectedPcmSha256') == clip['expectedPcmSha256']
                                             for c, clip in zip(cases, clips)),
                   'alignmentSha256': sha(alignment_bytes), 'clips': cases,
                   'manifestSha256': sha(args.manifest.read_bytes()),
                   'runtimeUpdatesSha256': sha(args.updates.read_bytes()),
                   'endingReviewSha256': sha(ending_bytes),
                   'speechEnvelopeSha256': sha(envelope_bytes),
                   'humanListeningClaim': False, 'physicalDeviceClaim': False,
                   'machineWordBoundariesAreNotSampleExactSilenceMeasurements': True,
                   'textMetadataIsNotSpokenAudioProof': True,
                   'allRawAsrWordIntervalsProtected': True,
                   'rawAsrProtection': raw_protection,
                   'passed': len(cases) == 12 and all(c['passed'] for c in cases)})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('source-identity', 'manifest', 'alignment', 'boundary-envelopes', 'canonical-map', 'updates',
                 'ending-review', 'media-directory', 'report'):
        parser.add_argument('--'+name, required=True, type=Path)
    parser.add_argument('--source', type=Path)
    args = parser.parse_args()
    try:
        report = verify(args)
    except (KeyError, OSError, ValueError, TypeError, subprocess.CalledProcessError) as error:
        report = {'schemaVersion': 1, 'sourceSha256': SOURCE_SHA, 'passed': False, 'error': str(error)}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps({'passed': report['passed'], 'cases': len(report.get('clips', [])),
                      'failed': [c for c in report.get('clips', []) if not c['passed']],
                      'error': report.get('error')}, indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    sys.exit(main())

