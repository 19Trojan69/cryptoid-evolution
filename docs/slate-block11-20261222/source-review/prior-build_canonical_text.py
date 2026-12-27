"""Bind Block10 supplied written text to the exact published scene inventory.

No network calls, audio timing generation, publication or personal approval.
The copied published timing fields are explicitly old reference metadata only.
"""
from pathlib import Path
import copy
import datetime
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parent.parent
WORKSPACE = ROOT.parent
SOURCE = WORKSPACE/'block09/product-source/frontend/src/pages/story/robotCampaign.json'
STUDIO = ROOT/'studio/fresh-state-revision-11-20261219T081835Z.json'
BASELINE = ROOT/'release/baseline.json'
USER = ROOT/'user-supplied-text.txt'
FROZEN = WORKSPACE/'block09/release/frozen-candidate-manifest.json'
MERGE = WORKSPACE/'block09/release/merge-tree-and-refs-verification.json'
FRESH_MERGE = ROOT/'release/fresh-baseline-git-commit.json'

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
assert baseline['baselineTestnetCommit']==merge['commit']['sha']=='806105fc91a718b345decdf62e9930a5712e1f42'
assert merge['commit']['tree']==frozen['candidateTree']=='30b35685534f2a60044b821126c248fe80801096'
assert frozen['candidateCommit'] in merge['commit']['parents']
fresh_merge = read(FRESH_MERGE)
assert fresh_merge['sha']==baseline['baselineTestnetCommit']
assert fresh_merge['tree']['sha']==frozen['candidateTree']
assert [p['sha'] for p in fresh_merge['parents']]==merge['commit']['parents']
prior_gate_path = WORKSPACE/'block09/review/final-release-gate-independent-review.json'
prior_gate = read(prior_gate_path)
assert prior_gate['passed'] is True and not prior_gate['blockingFindings']
assert prior_gate['candidateTree']==frozen['candidateTree']
for name, expected in prior_gate['receiptSha256'].items():
    assert sha((WORKSPACE/'block09'/name).read_bytes())==expected, name

studio_raw = STUDIO.read_bytes()
studio = json.loads(studio_raw)
assert studio['revision']==11
block = next(b for b in studio['state']['blocks'] if b['number']==10)
slates = sorted(block['slates'], key=lambda s:s['number'])
assert block['id']=='block-10' and block['archived'] is False
assert [s['number'] for s in slates]==list(range(132,144))
user_raw = USER.read_bytes()
user_text = user_raw.decode('utf-8')
assert user_text.endswith('\n') and not user_text.startswith('\ufeff')
paragraphs = re.split(r'\n\s*\n', user_text.strip('\n'))
assert len(paragraphs)==12
bosses = ['vezrakh','orzhaven','keldroth','zhavrek']
canonical_scenes = []
baseline_scenes = {}
rows = []
for i, (paragraph, slate) in enumerate(zip(paragraphs, slates)):
    level = 45+i//3
    boss = bosses[i//3]
    scene = [f'level-{level}',boss,boss+'-outro'][i%3]
    original = source[scene]
    assert original['level']==level
    assert slate['sourceMetadata']['sceneKey']==scene
    assert slate['id']==f'slate-{132+i}' and slate['level']==str(level)
    lines = [' '.join(w['text'] for w in group['words']) for group in original['timing']['groups']]
    literal = '\n'.join(lines)
    assert literal==paragraph==slate['text']==slate['originalText'], scene
    assert paragraph.splitlines()==lines
    assert [line.split() for line in paragraph.splitlines()]==[[w['text'] for w in g['words']] for g in original['timing']['groups']]
    canonical_scenes.append({'sceneId':scene,'slate':132+i,**copy.deepcopy(original)})
    baseline_scenes[scene]=copy.deepcopy(original)
    rows.append({'slate':132+i,'scene':scene,'level':level,'kind':original['kind'],
                 'textSha256':sha(paragraph.encode()),'words':len(paragraph.split()),'groups':len(lines),
                 'exactUserParagraphStudioAndPublishedSourceMatch':True,
                 'exactUnicodeWordsAndGroupBoundariesMatch':True,
                 'groupKinds':[g['kind'] for g in original['timing']['groups']],
                 'personalStatus':slate['status'],'personalListened':slate['listened'],
                 'personalChecks':slate['checks']})
words = sum(r['words'] for r in rows)
groups = sum(r['groups'] for r in rows)
assert (words,groups)==(529,58)
canonical = {'schemaVersion':1,'block':10,'source':{
    'path':'frontend/src/pages/story/robotCampaign.json','snapshotSha256':sha(source_raw),
    'baseCommit':baseline['baselineTestnetCommit'],'userSuppliedTextSha256':sha(user_raw),
    'note':'Actual released Testnet campaign; all12 scene texts and58 group boundaries exactly match fresh user text and fresh Studio revision11. Old timing retained solely as reference; new audio alignment follows independent recognition.'},
    'counts':{'scenes':12,'words':words,'groups':groups,'levels':4},'slateRange':[132,143],
    'levelRange':[45,48],'scenes':canonical_scenes}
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
    'sceneCount':12,'canonicalWordCount':words,'canonicalGroupCount':groups,
    'all12SourceTextsAndGroupKindsPreserved':True,'referenceTimingsAreOldPublishedOnly':True,
    'newAlignmentNotInferredFromOldTimings':True,'freshStudioRevision':11,
    'freshStudioSnapshotSha256':sha(studio_raw),'baselineReceiptSha256':sha(BASELINE.read_bytes()),
    'previousQualifiedCandidateManifestSha256':sha(FROZEN.read_bytes()),
    'previousActualMergeReceiptSha256':sha(MERGE.read_bytes()),
    'freshNativeBaselineCommitReceiptSha256':sha(FRESH_MERGE.read_bytes()),
    'freshNativeCommitAndTreeExactlyMatch':True,
    'previousIndependentGateSha256':sha(prior_gate_path.read_bytes()),
    'previousGateReceiptHashesRechecked':len(prior_gate['receiptSha256']),
    'exactSuppliedTextComparisonPerformed':True,'unicodeNormalizationApplied':False,
    'spokenWordEqualityClaim':False,'personalHearingClaim':False}
save(ROOT/'canonical-source-binding.json',binding)
save(ROOT/'user-text-map-proof.json',{'passed':True,'sourceTextSha256':sha(user_raw),
    'canonicalSnapshotSha256':sha(canonical_raw),'sceneCount':12,'groupCount':groups,
    'wordCount':words,'all12ParagraphsAndAll58SentenceGroupsExactlyMatch':True,
    'unicodeNormalizationApplied':False,'personalHearingClaim':False})
save(ROOT/'source-review/user-text-source-comparison.json',{
    'schemaVersion':1,'passed':True,'recordedAtUtc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'sourceTextFile':'user-supplied-text.txt','userFileRawSha256':sha(user_raw),
    'userFileLiteralOrigin':'Root coordinator copied the current supplied message with exact Unicode and paragraph lines; this agent compares that immutable local file.',
    'block':10,'scenes':12,'words':words,'groups':groups,'sourceBinding':binding,'rows':rows,
    'noNewAudioTimingProduced':True,'oldPublishedTimingReferenceOnly':True,
    'personalHearingClaim':False,'spokenWordEqualityClaim':False,
    'limitations':['Written-text source comparison does not prove audible word equality or audio timing.',
                   'Fresh state is revision11 at the recorded observation; later writes must reread current state and preserve personal fields.',
                   'Existing expected-text artifacts describe the earlier audio-only intake and are superseded by this supplied-text binding.']})
print(json.dumps({'passed':True,'scenes':12,'words':words,'groups':groups,
                  'sourceTextSha256':sha(user_raw),'canonicalSnapshotSha256':sha(canonical_raw),
                  'priorGateReceiptHashesRechecked':len(prior_gate['receiptSha256'])}))
