#!/usr/bin/env python3
"""Plan original-rate contiguous clips without reading or slicing audio.

Uses guarded midpoint/outer-gap planning with this Block09 source identity.
An explicit fresh source-bound ending-review decision is required; no earlier
block's tail exception or ending constant is reused.
"""
from pathlib import Path
import argparse
import hashlib
import json
import re

SOURCE_SHA = 'b902127fa7936590175f84708eead8afb6d3c968b74ae9f7addce773571b183c'
SOURCE_FRAMES = 13_574_400

SR = 48_000
CH = 2
MIN_FADE = 14_400
MAX_FADE = 28_800
SPEECH_GUARD = 16_800
OVERLAP_GUARD = 2_400
MIN_LEAD = 28_800
MIN_TAIL = 86_400


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--alignment', type=Path, required=True)
    parser.add_argument('--boundary-envelopes', type=Path, required=True,
                        help='Independent both-model outer speech estimates, source/hash bound')
    parser.add_argument('--source-sha256', required=True)
    parser.add_argument('--source-frames', type=int, required=True)
    parser.add_argument('--source-library-file-id', required=True)
    parser.add_argument('--source-filename', required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--asset-directory', default='suno-block09-20261219')
    parser.add_argument('--ending-treatment', required=True,
                        choices=('guarded-fade', 'preserve-natural'))
    parser.add_argument('--ending-review', type=Path, required=True,
                        help='Fresh Block09 ending evidence/decision JSON, bound by SHA-256')
    parser.add_argument('--uncertain-tail-end-sample', type=int,
                        help='Optional conservative model-only endpoint, separate from canonical text')
    args = parser.parse_args()
    assert re.fullmatch(r'[0-9a-f]{64}', args.source_sha256)
    assert args.source_sha256 == SOURCE_SHA
    assert args.source_frames == SOURCE_FRAMES and args.source_library_file_id
    assert re.fullmatch(r'[a-z0-9-]+', args.asset_directory)
    alignment_bytes = args.alignment.read_bytes()
    alignment = json.loads(alignment_bytes)
    envelope_bytes = args.boundary_envelopes.read_bytes()
    envelope = json.loads(envelope_bytes)
    assert envelope['sourceSha256'] == args.source_sha256
    assert [s['scene'] for s in envelope['scenes']] == [a['scene'] for a in alignment]
    bounds = []
    for item, estimated in zip(alignment, envelope['scenes']):
        first = min(round(item['first']*SR), estimated['firstSpeechSample'])
        last = max(round(item['last']*SR), estimated['lastSpeechSample'])
        assert type(first) is int and type(last) is int and 0 <= first < last <= args.source_frames
        bounds.append((first, last))
    ending_review_bytes = args.ending_review.read_bytes()
    ending_review = json.loads(ending_review_bytes)
    assert ending_review['sourceSha256'] == args.source_sha256
    assert ending_review['decision'] == args.ending_treatment
    assert len(alignment) == 15
    assert [item['slate'] for item in alignment] == list(range(117, 132))
    assert [(item['level'], item['kind']) for item in alignment] == [
        (level, kind) for level in range(40, 45) for kind in ('briefing', 'intro', 'outro')]
    assert len({item['scene'] for item in alignment}) == 15
    assert sum(len(item['words']) for item in alignment) == 634
    previous_word_end = -1
    for item in alignment:
        words = item['words']
        assert item['first'] == words[0]['start'] and item['last'] == words[-1]['end']
        for word in words:
            first, last = round(word['start']*SR), round(word['end']*SR)
            assert 0 <= first < last <= args.source_frames
            assert first >= previous_word_end
            previous_word_end = last
    midpoints = [round((left[1]+right[0])/2) for left, right in zip(bounds, bounds[1:])]
    starts, ends = [0]+midpoints, midpoints+[args.source_frames]
    for i in range(len(alignment)-1):
        last = bounds[i][1]
        first = bounds[i+1][0]
        ends[i] = max(ends[i], last+MIN_FADE+SPEECH_GUARD)
        starts[i+1] = min(starts[i+1], first-MIN_FADE-SPEECH_GUARD)
        assert starts[i+1] >= last+OVERLAP_GUARD, (
            i, 'Gap too tight for guarded fades; requires independent boundary review')
        assert ends[i] <= first-OVERLAP_GUARD, (
            i, 'Gap too tight for guarded fades; requires independent boundary review')
    clips = []
    for i, item in enumerate(alignment):
        start, end = starts[i], ends[i]
        first, last = round(item['first']*SR), round(item['last']*SR)
        guard_first, guard_last = bounds[i]
        fade_in = min(MAX_FADE, guard_first-start-SPEECH_GUARD)
        fade_out = min(MAX_FADE, end-guard_last-SPEECH_GUARD)
        assert fade_in >= MIN_FADE, (item['scene'], 'Insufficient opening music for guarded fade')
        lead = max(0, MIN_LEAD-(guard_first-start))
        tail = max(0, MIN_TAIL-(end-guard_last))
        final = i == len(alignment)-1
        if final:
            review_end = max(guard_last, args.uncertain_tail_end_sample or guard_last)
            assert last <= review_end <= args.source_frames
            tail = max(tail, MIN_TAIL-(end-review_end))
            if args.ending_treatment == 'preserve-natural':
                fade_out = 0
                tail = max(tail, MIN_TAIL)
            else:
                fade_out = min(MAX_FADE, end-review_end-SPEECH_GUARD)
                assert fade_out >= MIN_FADE, 'Ending lacks a guarded non-speech fade interval'
        else:
            assert fade_out >= MIN_FADE, (item['scene'], 'Insufficient ending music for guarded fade')
        assert fade_in+fade_out <= end-start
        clip = {'scene': item['scene'], 'slate': item['slate'], 'level': item['level'],
                'kind': item['kind'],
                'path': f"frontend/public/story/{args.asset_directory}/level-{item['level']}-{item['kind']}.mp3",
                'sourceStartSample': start, 'sourceEndSample': end,
                'leadPadSamples': lead, 'tailPadSamples': tail,
                'fadeInSamples': fade_in, 'fadeOutSamples': fade_out,
                'firstSpeechSample': first, 'lastSpeechSample': last,
                'firstSpeechGuardSample': guard_first, 'lastSpeechGuardSample': guard_last,
                'outputSamples': lead+end-start+tail, 'rate': 1,
                'codec': 'libmp3lame', 'bitrate': '320k'}
        if final:
            clip['endingTreatment'] = ('preserve-original-natural-ending-without-added-fade'
                                       if args.ending_treatment == 'preserve-natural'
                                       else 'guarded-squared-fade')
            clip['completeSourceEndingRetained'] = True
            clip['reviewSpeechEndSample'] = review_end
        clips.append(clip)
    overlaps = []
    for previous, current in zip(clips, clips[1:]):
        assert current['sourceStartSample'] <= previous['sourceEndSample']
        if current['sourceStartSample'] < previous['sourceEndSample']:
            frames = previous['sourceEndSample']-current['sourceStartSample']
            overlaps.append({'previousScene': previous['scene'], 'currentScene': current['scene'],
                             'sourceStartSample': current['sourceStartSample'],
                             'sourceEndSample': previous['sourceEndSample'],
                             'duplicatedMusicSamples': frames, 'duplicatedMusicSeconds': frames/SR,
                             'afterPreviousSpeechSeconds': (current['sourceStartSample']-previous['lastSpeechGuardSample'])/SR,
                             'beforeCurrentSpeechSeconds': (current['firstSpeechGuardSample']-previous['sourceEndSample'])/SR,
                             'classification': 'aligned-non-speech-music-only'})
    assert sum(c['sourceEndSample']-c['sourceStartSample'] for c in clips) == (
        args.source_frames+sum(o['duplicatedMusicSamples'] for o in overlaps))
    plan = {'schemaVersion': 1, 'state': 'planned-not-rendered', 'sampleRate': SR,
            'channels': CH, 'rate': 1,
            'source': {'sha256': args.source_sha256, 'decodedSamples': args.source_frames,
                       'libraryFileId': args.source_library_file_id,
                       'originalFilename': args.source_filename},
            'alignmentSha256': hashlib.sha256(alignment_bytes).hexdigest(),
            'boundaryEnvelopesSha256': hashlib.sha256(envelope_bytes).hexdigest(),
            'endingReview': {'path': str(args.ending_review.resolve()),
                             'sha256': hashlib.sha256(ending_review_bytes).hexdigest(),
                             'decision': args.ending_treatment,
                             'uncertainTailEndSample': args.uncertain_tail_end_sample},
            'constraints': {'minSnrDb': 35, 'minFadeSamples': MIN_FADE,
                            'minSpeechGuardSamples': SPEECH_GUARD,
                            'minOverlapSpeechGuardSamples': OVERLAP_GUARD,
                            'minLeadSamples': MIN_LEAD, 'minTailSamples': MIN_TAIL},
            'musicOnlyOverlaps': overlaps, 'clips': clips,
            'hearingApproval': 'open; collect model differences and final-tail flags for END round',
            'codecPolicy': 'MP3 candidate only; measure SNR, use same-rate PCM16 WAV if MP3 fails >=35dB gate'}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(plan, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps({'state': plan['state'], 'clips': len(clips),
                      'sourceFrames': args.source_frames,
                      'duplicatedMusicFrames': sum(o['duplicatedMusicSamples'] for o in overlaps),
                      'finalSourceEndSample': clips[-1]['sourceEndSample']}, indent=2))


if __name__ == '__main__':
    main()

