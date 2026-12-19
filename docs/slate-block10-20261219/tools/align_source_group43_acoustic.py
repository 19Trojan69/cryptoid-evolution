#!/usr/bin/env python3
"""Map unchanged canonical tokens to two independent prompt-free transcripts.

Adapted from docs/slate-block05-20261217/align_source.py. No audio is opened,
rendered or edited. Canonical text is never given to acoustic recognition.
"""
from pathlib import Path
import argparse
import hashlib
import json
import math
import re


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source_group = parser.add_mutually_exclusive_group(required=True)
    source_group.add_argument('--campaign', type=Path,
                              help='Exact robotCampaign-shaped canonical snapshot')
    source_group.add_argument('--canonical-map', type=Path,
                              help='Root canonical/canonical-map.json snapshot')
    parser.add_argument('--transcripts', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--source-sha256', required=True)
    parser.add_argument('--first-level', type=int, default=45)
    parser.add_argument('--last-level', type=int, default=48)
    parser.add_argument('--first-slate', type=int, default=132)
    parser.add_argument('--word-count', type=int, default=529)
    parser.add_argument('--group-count', type=int, default=58)
    parser.add_argument('--global-path-blocker', type=Path, help='Preserved original globally blocked path diagnostic; never a waiver of timing checks')
    parser.add_argument('--group-evidence', action='append', type=Path, default=[],
                        help='Explicit actual acoustic alignment of an otherwise blocked group')
    args = parser.parse_args()
    assert re.fullmatch(r'[0-9a-f]{64}', args.source_sha256)
    canonical_path = args.campaign or args.canonical_map
    canonical_bytes = canonical_path.read_bytes()
    canonical = json.loads(canonical_bytes)
    data = ({scene['sceneId']: scene for scene in canonical['scenes']}
            if args.canonical_map else canonical)
    scenes = [k for k, v in data.items()
              if args.first_level <= v['level'] <= args.last_level]
    assert len(scenes) == (args.last_level-args.first_level+1)*3 == 12
    assert [(data[s]['level'], data[s]['kind']) for s in scenes] == [
        (level, kind) for level in range(args.first_level, args.last_level+1)
        for kind in ('briefing', 'intro', 'outro')]
    expected, groups = [], []
    for si, scene in enumerate(scenes):
        for gi, group in enumerate(data[scene]['timing']['groups']):
            indices = []
            for word in group['words']:
                indices.append(len(expected))
                expected.append({'expected': word['text'], 'scene': scene,
                                 'slate': args.first_slate+si,
                                 'level': data[scene]['level'],
                                 'kind': data[scene]['kind'], 'groupIndex': gi})
            assert indices, (scene, gi, 'Empty canonical group')
            groups.append(indices)
    assert len(expected) == args.word_count and len(groups) == args.group_count
    norm = lambda s: re.sub('[^a-z0-9]', '', s.lower().replace('’', "'"))
    models, details, transcript_hashes = {}, {}, {}
    for name in ('small.en', 'base.en'):
        transcript_bytes = (args.transcripts/f'transcript-{name}.json').read_bytes()
        raw = json.loads(transcript_bytes)
        assert raw['sourceSha256'] == args.source_sha256
        assert raw['model'] in (name, f'Systran/faster-whisper-{name}')
        assert raw.get('independent', True) is True
        assert raw['initialPrompt'] is None and raw['hotwords'] is None
        assert raw.get('expectedTextSupplied', raw.get('canonicalTextProvided')) is False
        assert raw['revision'] == {
            'small.en': 'd1d751a5f8271d482d14ca55d9e2deeebbae577f',
            'base.en': '3d3d5dee26484f91867d81cb899cfcf72b96be6c',
        }[name]
        transcript_hashes[name] = hashlib.sha256(transcript_bytes).hexdigest()
        words = [w for segment in raw['segments'] for w in segment['words']]
        n, m = len(expected), len(words)
        dp = [[math.inf]*(m+1) for _ in range(n+1)]
        back = {}
        dp[0][0] = 0
        for i in range(n+1):
            for j in range(m+1):
                cost = dp[i][j]
                if not math.isfinite(cost):
                    continue
                options = []
                if i < n and j < m:
                    equal = norm(expected[i]['expected']) == norm(words[j]['word'])
                    options.append((i+1, j+1, 0 if equal else 1,
                                    'equal' if equal else 'substitution'))
                if i < n:
                    options.append((i+1, j, 1.2, 'unrecognized-canonical'))
                if j < m:
                    options.append((i, j+1, 1.2, 'additional-asr'))
                for count in (2, 3):
                    if i < n and j+count <= m and norm(expected[i]['expected']) == ''.join(
                            norm(w['word']) for w in words[j:j+count]):
                        options.append((i+1, j+count, .05, 'merged-asr-words'))
                for ni, nj, increment, operation in options:
                    if cost+increment < dp[ni][nj]-1e-8:
                        dp[ni][nj] = cost+increment
                        back[ni, nj] = (i, j, operation)
        i, j, operations = n, m, []
        while i or j:
            pi, pj, operation = back[i, j]
            operations.append((pi, i, pj, j, operation))
            i, j = pi, pj
        mapped, extra = [None]*n, []
        for a, b, c, d, operation in reversed(operations):
            if a == b:
                extra.extend(words[c:d])
                continue
            assert b-a == 1
            mapped[a] = {**expected[a], 'model': name, 'mapping': operation,
                         'word': ' '.join(w['word'].strip() for w in words[c:d]) if c < d else None,
                         'start': words[c]['start'] if c < d else None,
                         'end': words[d-1]['end'] if c < d else None,
                         'probability': min(w['probability'] for w in words[c:d]) if c < d else None}
        models[name] = mapped
        details[name] = {'recognizedWords': len(words), 'alignmentCost': dp[n][m],
                         'exactMatches': sum(w['mapping'] == 'equal' for w in mapped),
                         'mergedWords': sum(w['mapping'] == 'merged-asr-words' for w in mapped),
                         'differences': [w for w in mapped if w['mapping'] != 'equal'],
                         'additionalAsrWords': extra,
                         'invalidDurations': [w for w in mapped
                                              if w['start'] is None or w['end'] <= w['start']]}
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output/'asr-comparison.json').write_text(json.dumps(details, ensure_ascii=False, indent=2)+'\n')
    supplemental, supplemental_hashes = {}, {}
    for evidence_path in args.group_evidence:
        evidence_bytes = evidence_path.read_bytes()
        evidence = json.loads(evidence_bytes)
        assert evidence['sourceSha256'] == args.source_sha256
        assert evidence['canonicalTextProvided'] is True
        assert evidence['independentRecognition'] is False
        assert evidence['arbitraryInterpolation'] is False
        assert evidence['method'] in ('ctranslate2-whisper-align',
                                      'hybrid-independent-asr-and-transcript-assisted-acoustic-split')
        assert evidence.get('provenance'), 'Actual acoustic feature/model provenance required'
        key = (evidence['scene'], evidence['groupIndex'])
        assert key not in supplemental, 'Duplicate acoustic group evidence'
        supplemental[key] = evidence
        supplemental_hashes[str(evidence_path.resolve())] = hashlib.sha256(evidence_bytes).hexdigest()
    choices, blockers, supplemental_used = [], [], []
    for indices in groups:
        options = []
        for name, words in models.items():
            part = [words[i] for i in indices]
            valid = all(w['start'] is not None and w['end'] > w['start'] for w in part)
            valid = valid and all(a['end'] <= b['start']+1e-7 for a, b in zip(part, part[1:]))
            if valid:
                penalty = sum(w['mapping'] not in ('equal', 'merged-asr-words') for w in part)
                options.append((name, penalty+(.02 if name == 'base.en' else 0), part))
        first_expected = expected[indices[0]]
        key = (first_expected['scene'], first_expected['groupIndex'])
        if key in supplemental:
            if options:
                # A locally positive option may be globally unusable because it
                # borrowed the preceding sentence's word. Require the preserved
                # exact failed path, not a caller assertion or arbitrary waiver.
                assert args.global_path_blocker and args.global_path_blocker.is_file()
                blocker_bytes = args.global_path_blocker.read_bytes()
                blocker = json.loads(blocker_bytes)
                assert hashlib.sha256(blocker_bytes).hexdigest() == supplemental[key]['globalPathBlockerSha256']
                assert blocker['sourceSha256'] == args.source_sha256
                assert blocker['qualifyingAlignmentProduced'] is False
                assert blocker['groupIndex'] == len(choices) == 43
                assert key == ('keldroth-outro', 2)
                assert blocker['currentCanonical'] == [expected[i] for i in indices]
                assert blocker['previousCanonical'] == [expected[i] for i in groups[len(choices)-1]]
                assert json.loads(json.dumps(options)) == blocker['currentOptions']
                assert json.loads(json.dumps(choices[-1])) == blocker['previousOptions']
                assert blocker['previousStates']
                assert all(old[2][-1]['end'] > new[2][0]['start']+1e-7
                           for state in blocker['previousStates']
                           for old in [choices[-1][int(state)]] for new in options)
                options = []
            else:
                assert not options, 'Supplemental assisted alignment requires a blocked independent group'
            evidence = supplemental[key]
            assert [w['expected'] for w in evidence['words']] == [expected[i]['expected'] for i in indices]
            part = []
            for ei, aw in zip(indices, evidence['words']):
                assert all(type(aw[t]) in (int, float) and math.isfinite(aw[t]) for t in ('start', 'end'))
                assert 0 <= aw['start'] < aw['end']
                independent = aw.get('independentRecognition', False)
                assert type(independent) is bool
                if independent:
                    original = models[aw['model']][ei]
                    assert original['mapping'] == 'equal'
                    assert (original['start'], original['end'], original['expected']) == (
                        aw['start'], aw['end'], aw['expected'])
                part.append({**expected[ei],
                             'model': aw['model'] if independent else 'canonical-assisted-ctranslate2-whisper-align',
                             'mapping': 'equal' if independent else 'canonical-assisted-acoustic-boundary',
                             'word': original['word'] if independent else aw['expected'],
                             'start': aw['start'], 'end': aw['end'],
                             'probability': original['probability'] if independent else None,
                             'independentRecognition': independent,
                             'canonicalTextProvided': not independent})
            assert all(a['end'] <= b['start']+1e-7 for a, b in zip(part, part[1:]))
            options.append(('canonical-assisted-ctranslate2-whisper-align', 0, part))
            supplemental_used.append({'scene': key[0], 'groupIndex': key[1],
                                      'method': evidence['method'],
                                      'canonicalTextProvided': True, 'independentRecognition': False,
                                      'assistedWordCount': sum(not w['independentRecognition'] for w in part),
                                      'retainedIndependentWordCount': sum(w['independentRecognition'] for w in part)})
        if not options:
            blockers.append({'canonicalGroup': [expected[i] for i in indices],
                             'modelMappings': {name: [words[i] for i in indices]
                                               for name, words in models.items()}})
        choices.append(options)
    if blockers:
        diagnostic = {'sourceSha256': args.source_sha256, 'sceneCount': len(scenes),
                      'wordCount': len(expected), 'groupCount': len(groups),
                      'canonicalSnapshotSha256': hashlib.sha256(canonical_bytes).hexdigest(),
                      'transcriptSha256': transcript_hashes, 'blockedGroups': blockers,
                      'wordsUnrecognizedByBothModels': [expected[i] for i in range(len(expected))
                                                       if all(models[n][i]['mapping'] == 'unrecognized-canonical'
                                                              for n in models)],
                      'alignmentProduced': False, 'humanListeningClaim': False}
        (args.output/'alignment-blockers.json').write_text(json.dumps(diagnostic, ensure_ascii=False, indent=2)+'\n')
        raise ValueError(f'{len(blockers)} groups lack a fully positive independent timestamp option; see alignment-blockers.json')
    states = [{}]
    for gi, options in enumerate(choices):
        current = {}
        for oi, (name, cost, part) in enumerate(options):
            if gi == 0:
                current[oi] = (cost, None)
                continue
            possible = [(score+cost, prev) for prev, (score, _) in states[-1].items()
                        if choices[gi-1][prev][2][-1]['end'] <= part[0]['start']+1e-7]
            if possible:
                current[oi] = min(possible)
        assert current, ('Whole-group times overlap', gi)
        states.append(current)
    index = min(states[-1], key=lambda k: states[-1][k][0])
    selected = []
    for gi in range(len(choices)-1, -1, -1):
        selected.append(choices[gi][index])
        index = states[gi+1][index][1]
    selected.reverse()
    flat = [word for _, _, part in selected for word in part]
    alignment = []
    for si, scene in enumerate(scenes):
        part = [{k: v for k, v in word.items() if k not in ('scene', 'slate', 'level', 'kind')}
                for word in flat if word['scene'] == scene]
        alignment.append({'scene': scene, 'slate': args.first_slate+si,
                          'level': data[scene]['level'], 'kind': data[scene]['kind'],
                          'words': part, 'first': part[0]['start'], 'last': part[-1]['end']})
    report = {'sceneCount': len(scenes), 'wordCount': len(expected), 'groupCount': len(groups),
              'sourceSha256': args.source_sha256,
              'canonicalSnapshotSha256': hashlib.sha256(canonical_bytes).hexdigest(),
              'transcriptSha256': transcript_hashes,
              'supplementalAcousticEvidenceSha256': supplemental_hashes,
              'supplementalAcousticGroups': supplemental_used,
              'modelGroupSelections': [
                  {'scene': expected[groups[i][0]]['scene'],
                   'groupIndex': expected[groups[i][0]]['groupIndex'], 'model': name,
                   'recognizedDifferences': sum(w['mapping'] not in ('equal', 'merged-asr-words') for w in part)}
                  for i, (name, _, part) in enumerate(selected)],
              'interSceneGaps': [
                  {'previous': a['scene'], 'next': b['scene'], 'speechEnd': a['last'],
                   'speechStart': b['first'], 'gap': round(b['first']-a['last'], 6),
                   'midpoint': round((b['first']+a['last'])/2, 6)}
                  for a, b in zip(alignment, alignment[1:])],
              'wordsUnrecognizedByBothModels': [expected[i] for i in range(len(expected))
                                               if all(models[n][i]['mapping'] == 'unrecognized-canonical'
                                                      for n in models)],
              'independentOnly': not bool(supplemental_used), 'allDurationsPositive': True,
              'monotonicWithinScenes': True, 'humanListeningClaim': False}
    args.output.mkdir(parents=True, exist_ok=True)
    for filename, value in [('alignment.json', alignment), ('alignment-report.json', report),
                            ('asr-comparison.json', details),
                            ('mapped-models.json', {'sourceSha256': args.source_sha256,
                                                   'canonicalSnapshotSha256': hashlib.sha256(canonical_bytes).hexdigest(),
                                                   'transcriptSha256': transcript_hashes,
                                                   'independentRecognition': True,
                                                   'expectedTextSuppliedToRecognition': False,
                                                   'models': models})]:
        (args.output/filename).write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps({k: report[k] for k in ('sceneCount', 'wordCount', 'groupCount',
                                           'sourceSha256', 'interSceneGaps')}, indent=2))


if __name__ == '__main__':
    main()

