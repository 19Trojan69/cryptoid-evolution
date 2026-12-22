"""Bind Block11 supplied written text to the exact published scene inventory.

No network calls, audio timing generation, publication or personal approval.
The copied published timing fields are explicitly old reference metadata only.
"""
from pathlib import Path
import argparse
import copy
import datetime
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parent.parent
WORKSPACE = ROOT.parent
PREVIOUS = WORKSPACE/'recovery/block10'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--studio', type=Path, required=True)
parser.add_argument('--expected-studio-revision', type=int, required=True)
args = parser.parse_args()
assert args.expected_studio_revision >= 14
SOURCE = ROOT/'source-review/published-campaign.json'
STUDIO = args.studio
assert STUDIO.is_absolute() and STUDIO.resolve().is_relative_to(ROOT.resolve())
BASELINE = ROOT/'release/baseline.json'
USER = ROOT/'user-supplied-text.txt'
FROZEN = PREVIOUS/'release/frozen-candidate-manifest.json'
MERGE = PREVIOUS/'release/merge-receipt.json'
PREVIOUS_NATIVE_MERGE = PREVIOUS/'release/merge-commit-native.json'
FRESH_MERGE = ROOT/'release/baseline-native-commit.json'

def sha(raw): return hashlib.sha256(raw).hexdigest()
def read(path): return json.loads(path.read_bytes())
def save(path, data):
    assert not path.exists(), 'Preserve existing canonical evidence: '+str(path)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n')
def git_blob(raw):
    return hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()

source_raw = SOURCE.read_bytes()
source = json.loads(source_raw)
frozen = read(FROZEN)
source_row = next(x for x in frozen['textFiles'] if x['path']=='frontend/src/pages/story/robotCampaign.json')
assert git_blob(source_raw)==source_row['sha']
baseline = read(BASELINE)
merge = read(MERGE)
assert baseline['block']==11 and baseline['firstSlate']==144 and baseline['lastSlate']==149
assert baseline['baselineTestnetCommit']==merge['releaseCommit']=='348644d8cb9431b65ac638ffc6d23c124e1e3652'
assert baseline['baselineTestnetTree']==merge['candidateTree']==frozen['candidateTree']=='c156d287328a57f9185d3b98bbc17aa1c89c8940'
assert merge['merged'] is True and merge['actualMergeTreeEqualsAcceptedCandidate'] is True
assert frozen['candidateCommit']==merge['candidateCommit']=='f4e3749b7e26c3b006837d416af4e7c105ae5d12'
assert merge['orderedParents']==['806105fc91a718b345decdf62e9930a5712e1f42', frozen['candidateCommit']]
previous_native_merge = read(PREVIOUS_NATIVE_MERGE)
fresh_merge = read(FRESH_MERGE)
for native in [previous_native_merge, fresh_merge]:
    assert native['sha']==baseline['baselineTestnetCommit']
    assert native['tree']['sha']==frozen['candidateTree']
    assert [p['sha'] for p in native['parents']]==merge['orderedParents']
prior_gate_path = PREVIOUS/'review/final-release-gate-independent-review.json'
prior_gate = read(prior_gate_path)
assert prior_gate['passed'] is True and not prior_gate['blockingFindings']
assert prior_gate.get('candidateCommit', prior_gate.get('candidateHead'))==frozen['candidateCommit']
assert prior_gate['candidateTree']==frozen['candidateTree']
for name, expected in prior_gate['receiptSha256'].items():
    assert sha((PREVIOUS/name).read_bytes())==expected, name

studio_raw = STUDIO.read_bytes()
studio = json.loads(studio_raw)
assert studio['revision']==args.expected_studio_revision
block = next(b for b in studio['state']['blocks'] if b['number']==11)
slates = sorted(block['slates'], key=lambda s:s['number'])
assert block['id']=='block-11' and block['archived'] is False
assert [s['number'] for s in slates]==list(range(144,150))
user_raw = USER.read_bytes()
user_text = user_raw.decode('utf-8')
assert user_text.endswith('\n') and not user_text.startswith('\ufeff')
paragraphs = re.split(r'\n\s*\n', user_text.strip('\n'))
assert len(paragraphs)==6
bosses = ['vorthaz','drazevorn']
canonical_scenes = []
baseline_scenes = {}
rows = []
for i, (paragraph, slate) in enumerate(zip(paragraphs, slates)):
    level = 49+i//3
    boss = bosses[i//3]
    scene = [f'level-{level}',boss,boss+'-outro'][i%3]
    original = source[scene]
    assert original['level']==level
    assert slate['sourceMetadata']['sceneKey']==scene
    assert slate['id']==f'slate-{144+i}' and slate['level']==str(level)
    lines = [' '.join(w['text'] for w in group['words']) for group in original['timing']['groups']]
    literal = '\n'.join(lines)
    assert literal==paragraph==slate['text']==slate['originalText'], scene
    assert paragraph.splitlines()==lines
    assert [line.split() for line in paragraph.splitlines()]==[[w['text'] for w in g['words']] for g in original['timing']['groups']]
    canonical_scenes.append({'sceneId':scene,'slate':144+i,**copy.deepcopy(original)})
    baseline_scenes[scene]=copy.deepcopy(original)
    rows.append({'slate':144+i,'scene':scene,'level':level,'kind':original['kind'],
                 'textSha256':sha(paragraph.encode()),'words':len(paragraph.split()),'groups':len(lines),
                 'exactUserParagraphStudioAndPublishedSourceMatch':True,
                 'exactUnicodeWordsAndGroupBoundariesMatch':True,
                 'groupKinds':[g['kind'] for g in original['timing']['groups']],
                 'personalStatus':slate['status'],'personalListened':slate['listened'],
                 'personalChecks':slate['checks']})
words = sum(r['words'] for r in rows)
groups = sum(r['groups'] for r in rows)
assert (words,groups)==(363,46)
canonical = {'schemaVersion':1,'block':11,'source':{
    'path':'frontend/src/pages/story/robotCampaign.json','snapshotSha256':sha(source_raw),
    'baseCommit':baseline['baselineTestnetCommit'],'userSuppliedTextSha256':sha(user_raw),
    'note':'Actual released Testnet campaign; all6 scene texts and46 group boundaries exactly match supplied user text and the current supplied Studio snapshot. Old timing retained solely as reference; new audio alignment follows independent recognition.'},
    'counts':{'scenes':6,'words':words,'groups':groups,'levels':2},'slateRange':[144,149],
    'levelRange':[49,50],'scenes':canonical_scenes}
canonical_raw = (json.dumps(canonical,ensure_ascii=False,indent=2)+'\n').encode()
canonical_path = ROOT/'canonical-map.json'
assert not canonical_path.exists()
canonical_path.write_bytes(canonical_raw)
(ROOT/'repo').mkdir(exist_ok=True)
save(ROOT/'repo/canonical-scenes-baseline.json',baseline_scenes)
binding = {'sourcePath':'frontend/src/pages/story/robotCampaign.json',
    'publishedCommit':baseline['baselineTestnetCommit'],'publishedTree':frozen['candidateTree'],
    'baselineSnapshotSha256':sha(source_raw),'baselineSourceGitBlob':git_blob(source_raw),
    'canonicalSnapshotSha256':sha(canonical_raw),'userSuppliedTextSha256':sha(user_raw),
    'sceneCount':6,'canonicalWordCount':words,'canonicalGroupCount':groups,
    'all6SourceTextsAndGroupKindsPreserved':True,'referenceTimingsAreOldPublishedOnly':True,
    'newAlignmentNotInferredFromOldTimings':True,'freshStudioRevision':args.expected_studio_revision,
    'freshStudioSnapshotSha256':sha(studio_raw),'baselineReceiptSha256':sha(BASELINE.read_bytes()),
    'previousQualifiedCandidateManifestSha256':sha(FROZEN.read_bytes()),
    'previousActualMergeReceiptSha256':sha(MERGE.read_bytes()),
    'freshNativeBaselineCommitReceiptSha256':sha(FRESH_MERGE.read_bytes()),
    'previousNativeMergeCommitReceiptSha256':sha(PREVIOUS_NATIVE_MERGE.read_bytes()),
    'freshNativeCommitAndTreeExactlyMatch':True,
    'previousIndependentGateSha256':sha(prior_gate_path.read_bytes()),
    'previousGateReceiptHashesRechecked':len(prior_gate['receiptSha256']),
    'exactSuppliedTextComparisonPerformed':True,'unicodeNormalizationApplied':False,
    'spokenWordEqualityClaim':False,'personalHearingClaim':False}
save(ROOT/'canonical-source-binding.json',binding)
save(ROOT/'user-text-map-proof.json',{'passed':True,'sourceTextSha256':sha(user_raw),
    'canonicalSnapshotSha256':sha(canonical_raw),'sceneCount':6,'groupCount':groups,
    'wordCount':words,'all6ParagraphsAndAll46SentenceGroupsExactlyMatch':True,
    'unicodeNormalizationApplied':False,'personalHearingClaim':False})
save(ROOT/'source-review/canonical-user-text-source-comparison.json',{
    'schemaVersion':1,'passed':True,'recordedAtUtc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'sourceTextFile':'user-supplied-text.txt','userFileRawSha256':sha(user_raw),
    'userFileLiteralOrigin':'This agent copied the current user message with exact Unicode and paragraph lines; the byte-bound text file is compared without rewriting.',
    'block':11,'scenes':6,'words':words,'groups':groups,'sourceBinding':binding,'rows':rows,
    'noNewAudioTimingProduced':True,'oldPublishedTimingReferenceOnly':True,
    'personalHearingClaim':False,'spokenWordEqualityClaim':False,
    'limitations':['Written-text source comparison does not prove audible word equality or audio timing.',
                   'Fresh Studio state is the explicit revision bound by this measurement; later writes must reread current state and preserve personal fields.',
                   'Earlier timings remain old published reference only; this metadata comparison never supplies new acoustic timings.']})
print(json.dumps({'passed':True,'scenes':6,'words':words,'groups':groups,
                  'sourceTextSha256':sha(user_raw),'canonicalSnapshotSha256':sha(canonical_raw),
                  'priorGateReceiptHashesRechecked':len(prior_gate['receiptSha256'])}))
