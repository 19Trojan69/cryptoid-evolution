#!/usr/bin/env python3
"""Prepare/apply only the fifteen Block09 narration URL/timing replacements.

Inputs must include a successful independently generated media-verification.json.
This script performs no inference, audio processing, Git mutation or publication.
Other campaign scenes and unrelated contract/inventory entries retain raw bytes.
"""
from __future__ import annotations
import argparse
import collections
import copy
import hashlib
import json
import math
from pathlib import Path
import shutil
import subprocess

BASE = '31c992425f5c1ce611bdd04b65f4b33f04cc1b5e'
WORKING_BASE = '76833e7119e32a5af07a71da5bc3f3f665988cef'
DOCS = 'docs/slate-block09-20261219'
PUBLIC = 'frontend/public/story/suno-block09-20261219'
CAMPAIGN = 'frontend/src/pages/story/robotCampaign.json'
CONTRACT = 'frontend/scripts/original-media-contract.json'
INVENTORY = 'docs/localization-20261209/media-inventory.json'
SEQUENCE = 'frontend/src/pages/story/storySequence.test.mjs'
SCENES = ('level-40', 'velzhar', 'velzhar-outro', 'level-41', 'korthaven', 'korthaven-outro', 'level-42', 'azravel', 'azravel-outro', 'level-43', 'threvask', 'threvask-outro', 'level-44', 'dorzheva', 'dorzheva-outro')
DECODER = json.JSONDecoder()
METHOD = ('Original-speed 48 kHz stereo contiguous source intervals, source-specific guarded squared music fades, '
          'explicitly measured music-only overlaps and optional digital-silence padding; complete source retention, '
          'canonical word alignment, exact pre-encode PCM hashes, decoded sample lengths and SNR >= 35 dB.')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def blob(data):
    return hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest()


def snr_db(check):
    value = check.get('snrDb')
    if value is None and check.get('noiseIsZero') is True:
        return math.inf
    require(isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value),
            'SNR must be measured, or explicitly infinite with noiseIsZero=true')
    return value


def ws(s, i):
    while i < len(s) and s[i].isspace():
        i += 1
    return i


def object_spans(s, start=0):
    """Return exact value spans, retaining every byte around them."""
    i = ws(s, start)
    require(s[i] == '{', 'Expected JSON object')
    i += 1
    result = {}
    while True:
        i = ws(s, i)
        if s[i] == '}':
            return result
        key, end = DECODER.raw_decode(s, i)
        require(isinstance(key, str) and key not in result, 'Duplicate/invalid JSON key')
        i = ws(s, end)
        require(s[i] == ':', 'Expected colon')
        a = ws(s, i + 1)
        _, b = DECODER.raw_decode(s, a)
        result[key] = (a, b)
        i = ws(s, b)
        require(s[i] in ',}', 'Expected comma or object end')
        if s[i] == ',':
            i += 1


def array_spans(s, start):
    i = ws(s, start)
    require(s[i] == '[', 'Expected JSON array')
    i += 1
    result = []
    while True:
        i = ws(s, i)
        if s[i] == ']':
            return result
        a = i
        _, b = DECODER.raw_decode(s, a)
        result.append((a, b))
        i = ws(s, b)
        require(s[i] in ',]', 'Expected comma or array end')
        if s[i] == ',':
            i += 1


def formatted(s, start, value):
    prefix = s[s.rfind('\n', 0, start) + 1:start]
    indent = prefix[:len(prefix) - len(prefix.lstrip())]
    return json.dumps(value, ensure_ascii=False, indent=2).replace('\n', '\n' + indent)


def replace_spans(s, replacements):
    last = len(s)
    for a, b, value in sorted(replacements, reverse=True):
        require(0 <= a <= b <= last, 'Overlapping replacement spans')
        s = s[:a] + value + s[b:]
        last = a
    return s


def replace_scene_fields(raw, updates):
    spans = object_spans(raw)
    replacements = []
    for scene in SCENES:
        a, b = spans[scene]
        current = raw[a:b]
        fields = object_spans(current)
        parts = []
        c, d = fields['audio']
        parts.append((c, d, json.dumps(updates[scene]['audio'], ensure_ascii=False)))
        c, d = fields['timing']
        timing_raw = current[c:d]
        timing = json.loads(timing_raw)
        new_timing = updates[scene]['timing']
        require(set(timing) == set(new_timing) == {'duration', 'groups'}, 'Unexpected timing structure')
        time_edits = []
        timing_fields = object_spans(timing_raw)
        e, f = timing_fields['duration']
        if timing['duration'] != new_timing['duration']:
            time_edits.append((e, f, json.dumps(new_timing['duration'], allow_nan=False)))
        group_spans = array_spans(timing_raw, timing_fields['groups'][0])
        require(len(group_spans) == len(new_timing['groups']), 'Sentence group count changed')
        for (g_start, g_end), group in zip(group_spans, new_timing['groups']):
            group_raw = timing_raw[g_start:g_end]
            group_fields = object_spans(group_raw)
            require(set(json.loads(group_raw)) == set(group), 'Sentence group fields changed')
            word_spans = array_spans(group_raw, group_fields['words'][0])
            require(len(word_spans) == len(group['words']), 'Sentence word count changed')
            for (w_start, w_end), word in zip(word_spans, group['words']):
                word_raw = group_raw[w_start:w_end]
                word_fields = object_spans(word_raw)
                require(set(json.loads(word_raw)) == set(word), 'Word fields changed')
                for endpoint in ['start', 'end']:
                    e, f = word_fields[endpoint]
                    if json.loads(word_raw[e:f]) != word[endpoint]:
                        absolute = g_start + w_start
                        time_edits.append((absolute+e, absolute+f, json.dumps(word[endpoint], allow_nan=False)))
        new_timing_raw = replace_spans(timing_raw, time_edits)
        require(json.loads(new_timing_raw) == new_timing, 'Scalar timing replacement mismatch')
        parts.append((c, d, new_timing_raw))
        replacements.append((a, b, replace_spans(current, parts)))
    changed = replace_spans(raw, replacements)
    after_spans = object_spans(changed)
    require(list(spans) == list(after_spans), 'Campaign order changed')
    for scene in spans:
        if scene not in SCENES:
            a, b = spans[scene]
            c, d = after_spans[scene]
            require(raw[a:b] == changed[c:d], f'Unrelated raw scene changed: {scene}')
    return changed


def replace_array_entries(raw, array_key, replacements):
    a, _ = object_spans(raw)[array_key]
    edits = []
    matched = set()
    for c, d in array_spans(raw, a):
        item = json.loads(raw[c:d])
        scene = item.get('scene')
        if scene in replacements:
            require(scene not in matched, f'Duplicate active entry: {scene}')
            matched.add(scene)
            edits.append((c, d, formatted(raw, c, replacements[scene])))
    require(matched == set(replacements), f'Missing array entries: {array_key}')
    changed = replace_spans(raw, edits)
    before_array = array_spans(raw, a)
    after_a, _ = object_spans(changed)[array_key]
    after_array = array_spans(changed, after_a)
    require(len(before_array) == len(after_array), 'Array count changed')
    for (c, d), (e, f) in zip(before_array, after_array):
        if json.loads(raw[c:d]).get('scene') not in replacements:
            require(raw[c:d] == changed[e:f], 'Unrelated raw media entry changed')
    return changed


def patch_sequence_test(text):
    """Add only Block09 manifests and mappings; retain every prior predicate."""
    scenes = ['level-40', 'velzhar', 'velzhar-outro',
              'level-41', 'korthaven', 'korthaven-outro',
              'level-42', 'azravel', 'azravel-outro',
              'level-43', 'threvask', 'threvask-outro',
              'level-44', 'dorzheva', 'dorzheva-outro']
    existing_level = "    [39, { block: '08', date: '20261218', briefing: 'level-39', intro: 'rhazkora', outro: 'rhazkora-outro' }],"
    new_levels = "\n".join(
        "    [%d, { block: '09', date: '20261219', briefing: '%s', intro: '%s', outro: '%s' }]," %
        (40+i, *scenes[i*3:i*3+3]) for i in range(5))
    existing_group = "    { block: '08', date: '20261218', scenes: ['level-35', 'vashravel', 'vashravel-outro', 'level-36', 'zorveth', 'zorveth-outro', 'level-37', 'drelkash', 'drelkash-outro', 'level-38', 'nerthavel', 'nerthavel-outro', 'level-39', 'rhazkora', 'rhazkora-outro'] },"
    new_group = "    { block: '09', date: '20261219', scenes: " + json.dumps(scenes).replace('\"', "'") + " },"
    anchor = '  assert.equal(reviewedBlock08.size, 15);'
    new_manifest = "  const block09Manifest = JSON.parse(readFileSync(new URL('../../../../docs/slate-block09-20261219/media-manifest.json', import.meta.url), 'utf8'));\n  const reviewedBlock09 = new Map(block09Manifest.clips.map(clip => [clip.scene, clip.path.split('.').at(-1)]));\n  assert.equal(reviewedBlock09.size, 15);"
    replacements = {
        anchor: anchor + "\n" + new_manifest,
        existing_level: existing_level + "\n" + new_levels,
        ": replacement.block === '08' ? reviewedBlock08.get(scene) : 'mp3';":
        ": replacement.block === '08' ? reviewedBlock08.get(scene)\n          : replacement.block === '09' ? reviewedBlock09.get(scene) : 'mp3';",
        existing_group: existing_group + "\n" + new_group,
        ": block === '06' || block === '07' || block === '08' ? clip.path.split('.').at(-1) : 'mp3';":
        ": block === '06' || block === '07' || block === '08' || block === '09' ? clip.path.split('.').at(-1) : 'mp3';",
    }
    for before, after in replacements.items():
        require(text.count(before) == 1, 'Sequence test drift: ' + before[:80])
        text = text.replace(before, after)
    return text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, required=True)
    parser.add_argument('--rendered', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True, help='Fresh private product-output directory')
    parser.add_argument('--verification', type=Path)
    parser.add_argument('--alignment', type=Path, required=True, help='Exact source alignment bound by the media manifest')
    parser.add_argument('--apply', action='store_true', help='Also apply the already verified outputs to --repo')
    args = parser.parse_args()
    repo, rendered, output = args.repo.resolve(), args.rendered.resolve(), args.output.resolve()
    require(not output.exists(), 'Use a fresh product-output directory')
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=repo, text=True).strip()
    require(head == WORKING_BASE, 'Integrator must begin at the exact isolated guard-only child of the actual Testnet baseline')
    source_bytes = {}
    for name in [CAMPAIGN, CONTRACT, INVENTORY, SEQUENCE]:
        baseline = subprocess.check_output(['git', 'show', BASE + ':' + name], cwd=repo)
        require((repo/name).read_bytes() == baseline, f'Product input differs from the baseline: {name}')
        source_bytes[name] = baseline
    raw = {k: v.decode('utf-8') for k, v in source_bytes.items()}
    old = json.loads(raw[CAMPAIGN])
    contract, inventory = json.loads(raw[CONTRACT]), json.loads(raw[INVENTORY])
    manifest_bytes = (rendered/'media-manifest.json').read_bytes()
    update_bytes = (rendered/'runtime-campaign-updates.json').read_bytes()
    verification_path = args.verification or rendered/'media-verification.json'
    verification_bytes = verification_path.read_bytes()
    manifest, updates, verification = map(json.loads, [manifest_bytes, update_bytes, verification_bytes])
    alignment_bytes = args.alignment.read_bytes()
    require(sha(alignment_bytes) == manifest['alignmentSha256'], 'Flat alignment artifact must match the manifest-bound exact bytes')
    require(list(updates) == list(SCENES), 'Updates must contain exactly the fifteen ordered Block09 scenes')
    require(len(old) == 149 and len(set(old) - set(SCENES)) == 134, 'Wrong campaign scene count')
    require(manifest['sampleRate'] == 48000 and manifest['channels'] == 2 and manifest['rate'] == 1, 'Wrong media format/rate')
    require(verification['passed'] is True, 'Fresh independent media verification has not passed')
    require(verification['manifestSha256'] == sha(manifest_bytes), 'Verification is for another manifest')
    require(verification['runtimeUpdatesSha256'] == sha(update_bytes), 'Verification is for other updates')
    require(verification['sourceSha256'] == manifest['source']['sha256'], 'Source identity mismatch')
    require(manifest['source']['sha256'] == 'b902127fa7936590175f84708eead8afb6d3c968b74ae9f7addce773571b183c', 'Wrong owner-supplied Block09 source')
    require(verification['orderedRuntimeWords'] == 634 and verification['orderedSentenceGroups'] == 70, 'Incorrect canonical counts')
    for flag in ['allOriginalSourceSamplesRetainedAtLeastOnce', 'allAlignedSpeechIntervalsRetainedExactlyOnce',
                 'allWordsWithinCompleteAudio', 'speechEndpointsMatchSourceSampleAlignment',
                 'allWordTextAndSampleTimesMatchSourceAlignment', 'preEncodePcmEquality']:
        require(verification[flag] is True, f'Unpassed source preservation gate: {flag}')
    require(verification.get('humanListeningClaim') is False and verification.get('physicalDeviceClaim') is False,
            'Machine processing must not claim personal/device hearing acceptance')
    require([c['scene'] for c in manifest['clips']] == list(SCENES), 'Manifest scenes are not complete/canonical')
    require([c['scene'] for c in verification['clips']] == list(SCENES), 'Verification scenes are not complete/canonical')
    require([c['slate'] for c in manifest['clips']] == list(range(117, 132)), 'Incorrect Slate numbers')
    word_count = group_count = 0
    media = {}
    for index, scene in enumerate(SCENES):
        new, previous = updates[scene], old[scene]
        clip, check = manifest['clips'][index], verification['clips'][index]
        level, kind = 40 + index//3, ['briefing', 'intro', 'outro'][index % 3]
        require(previous['level'] == level and previous['kind'] == kind, 'Unexpected scene assignment')
        require(set(new) == {'audio', 'timing'}, 'An update may change only audio/timing')
        old_groups, new_groups = previous['timing']['groups'], new['timing']['groups']
        require([(g['kind'], [w['text'] for w in g['words']]) for g in old_groups] ==
                [(g['kind'], [w['text'] for w in g['words']]) for g in new_groups], f'Canonical text/group change: {scene}')
        words = [w for g in new_groups for w in g['words']]
        word_count += len(words)
        group_count += len(new_groups)
        duration = new['timing']['duration']
        require(math.isfinite(duration) and round(duration*48000) == clip['outputSamples'], f'Incomplete duration: {scene}')
        require(all(0 <= w['start'] < w['end'] <= duration for w in words), f'Invalid word interval: {scene}')
        require(all(words[i]['end'] <= words[i+1]['start'] + 1e-8 for i in range(len(words)-1)), f'Overlapping words: {scene}')
        require(new['audio'].startswith('suno-block09-20261219/') and Path(new['audio']).name.startswith(f'level-{level}-{kind}.'), 'Unexpected audio path')
        require(clip['path'] == 'frontend/public/story/' + new['audio'], 'Manifest/runtime path mismatch')
        require(clip['rate'] == 1 and check['timeScale'] == 1 and check['passed'] is True and check['decodedSampleCountMatches'] is True, 'Unpassed clip gate')
        require(check['outputSamples'] == clip['outputSamples'] and check['sha256'] == clip['sha256'], 'Clip report identity mismatch')
        require(snr_db(check) >= 35, 'The original 35dB SNR gate is mandatory')
        f = rendered/'media'/Path(clip['path']).name
        b = f.read_bytes()
        require(sha(b) == clip['sha256'], f'Rendered file hash mismatch: {scene}')
        require(clip['path'].startswith(PUBLIC + '/') and '..' not in Path(clip['path']).parts, 'Unsafe media output path')
        media[scene] = (clip['path'], b)
    require((word_count, group_count) == (634, 70), 'Wrong complete word/group totals')
    require(len(contract['entries']) == 360 and contract['expectedCounts'] == {'audio': 150, 'raster': 210}, 'Media contract count changed')
    require(len(inventory['audio']) == 150, 'Audio inventory count changed')
    source_sha = manifest['source']['sha256']
    review = {'date': '2026-12-19', 'sourceSha256': source_sha, 'manifest': DOCS+'/media-manifest.json',
              'verification': DOCS+'/media-verification.json', 'method': METHOD,
              'machineTranscriptionIsNotListeningAcceptance': True, 'listeningClaim': False}
    reason = ('User-supplied Block 09 English Suno narration replaces this exact Level 40–44 scene at original 48 kHz stereo and rate 1. '
              'Every original source frame is retained at least once and each aligned speech interval exactly once; only the explicitly '
              'documented music-only transition intervals overlap. Source-specific guarded squared fades and optional digital-silence '
              'padding follow the fresh ending review. Separate verification binds all 634 canonical tokens and 70 groups to documented '
              'source-alignment estimates, exact PCM transforms, output lengths and byte hashes. All nineteen localized text alternatives '
              'remain unchanged. Recognition uncertainty remains for the shared hearing review; machine transcription and source-sample '
              'verification are not personal listening approval.')
    c_replacements, i_replacements = {}, {}
    for scene in SCENES:
        entries = [e for e in contract['entries'] if e.get('scene') == scene]
        items = [e for e in inventory['audio'] if e.get('scene') == scene]
        require(len(entries) == len(items) == 1, 'Expected one active inventory/contract item per scene')
        entry, item = copy.deepcopy(entries[0]), copy.deepcopy(items[0])
        path, data = media[scene]
        require(entry['path'] == item['path'] == 'frontend/public/story/' + old[scene]['audio'], 'Prior active media mismatch')
        entry.update(path=path, gitBlob=blob(data), sha256=sha(data), reason=reason)
        item.update(path=path, gitBlob=blob(data), replacementReview=review)
        c_replacements[scene], i_replacements[scene] = entry, item
    outputs = {CAMPAIGN: replace_scene_fields(raw[CAMPAIGN], updates),
               CONTRACT: replace_array_entries(raw[CONTRACT], 'entries', c_replacements),
               INVENTORY: replace_array_entries(raw[INVENTORY], 'audio', i_replacements),
               SEQUENCE: patch_sequence_test(raw[SEQUENCE])}
    outputs[DOCS+'/alignment.json'] = alignment_bytes.decode('utf-8')
    inventory_after = json.loads(outputs[INVENTORY])
    require('block09Replacement' not in inventory_after, 'A Block09 record already exists')
    overlaps = manifest.get('musicOnlyOverlaps', [])
    minimum_snr = min(snr_db(c) for c in verification['clips'])
    summary = {'date': '2026-12-19', 'sceneCount': 15, 'sourceSha256': source_sha,
               'mediaVerificationPassed': True, 'minimumMeasuredSnrDb': minimum_snr if math.isfinite(minimum_snr) else None,
               'allOutputNoiseIsZero': all(c.get('noiseIsZero') is True for c in verification['clips']),
               'scope': 'Only Slates 117–131 / Level 40–44 active narration URLs, durations and word timestamps change. '
                        'All 634 canonical words, 70 groups, all nineteen localized text alternatives, the campaign opening, Blocks 01–08, '
                        'other narration, authorization, gameplay and raster artwork remain unchanged.',
               'musicOnlyOverlapCount': len(overlaps), 'musicOnlyOverlapSamples': sum(c['duplicatedMusicSamples'] for c in overlaps),
               'musicOnlyOverlapSeconds': sum(c['duplicatedMusicSamples'] for c in overlaps)/48000,
               'musicOnlyOverlaps': overlaps, 'outputCodecCounts': dict(collections.Counter(c['codec'] for c in manifest['clips'])),
               'endingReview': {k: v for k, v in manifest.get('endingReview', {}).items() if k != 'path'},
               'verification': DOCS+'/media-verification.json',
               'limitations': 'Machine recognition and acoustic word estimates do not establish pronunciation or personal hearing approval. '
                              'Source-specific uncertainties remain open. Browser acceptance and publication are recorded separately.',
               'listeningClaim': False}
    inv_raw = outputs[INVENTORY]
    end = inv_raw.rfind('}')
    outputs[INVENTORY] = inv_raw[:end].rstrip() + ',\n  "block09Replacement": ' + json.dumps(summary, ensure_ascii=False, indent=2).replace('\n', '\n  ') + '\n' + inv_raw[end:]
    for name in [CAMPAIGN, CONTRACT, INVENTORY]:
        json.loads(outputs[name])
    unchanged_audio = []
    for entry in contract['entries']:
        if entry['kind'] != 'audio' or entry.get('scene') in SCENES:
            continue
        data = (repo/entry['path']).read_bytes()
        require(sha(data) == entry['sha256'] and blob(data) == entry['gitBlob'], f'Prior audio changed: {entry["path"]}')
        unchanged_audio.append({'path': entry['path'], 'sha256': sha(data)})
    require(len(unchanged_audio) == 135, 'Expected all other active audio including opening')
    output.mkdir(parents=True)
    receipts = {}
    for name, value in outputs.items():
        target = output/name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(value, encoding='utf-8')
        receipts[name] = {'beforeSha256': sha(source_bytes[name]) if name in source_bytes else None, 'afterSha256': sha(target.read_bytes())}
    for name, data in media.values():
        target = output/name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    report = {'schemaVersion': 1, 'baselineCommit': BASE, 'preparedOnly': not args.apply,
              'sceneIds': list(SCENES), 'changedScenes': 15, 'unchangedRawCampaignScenes': 134,
              'canonicalWords': 634, 'canonicalGroups': 70, 'contractEntries': 360, 'inventoryAudioEntries': 150,
              'targetScenesOnlyAudioAndTimingScalarsChanged': True,
              'unchangedActiveAudio': unchanged_audio, 'productFiles': receipts,
              'manifestSha256': sha(manifest_bytes), 'runtimeUpdatesSha256': sha(update_bytes),
              'verificationSha256': sha(verification_bytes), 'sourceSha256': source_sha,
              'personalHearingApproved': False, 'browserAcceptanceApproved': False, 'passed': True}
    (output/'integration-scope-verification.json').write_text(json.dumps(report, indent=2)+'\n')
    if args.apply:
        for name in [*outputs, *(name for name, _ in media.values())]:
            target = repo/name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(output/name, target)
    print(json.dumps({'passed': True, 'applied': args.apply, 'output': str(output), 'scenes': 15, 'words': 634, 'groups': 70}))


if __name__ == '__main__':
    main()
