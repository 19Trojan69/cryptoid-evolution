#!/usr/bin/env python3
"""Read-only strict Block 06 scope check against the actual published base.

The optional report is machine/source evidence, not listening, device or release
approval. The original uploaded recording and model/cache files stay private.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import math
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = "5d65092392545d81e30ce1c19df6f59dfe7c4b3a"
BASE_TREE = "4ea865a3858aabaafef9a0d6ee6e9bd150dfd8a0"
SOURCE_SHA256 = "424a490960a3dda2b2ac5a7a977327562db658276114d4aa30cc091c30b5f0f4"
SOURCE_LIBRARY_ID = "libfile_fde3_f-10409311f2888191919a53257ac376a3_e76b4b11a1a88191b2113517a34693a1"
SOURCE_FRAMES = 13_440_000
SOURCE_PCM_SHA256 = "ad908be47b09d2d01982bd0f67429752ccb02b80acba6977d3b6453adc84881d"
SR = 48_000
SCENES = (
    "level-25", "thervoss", "thervoss-outro",
    "level-26", "akraveth", "akraveth-outro",
    "level-27", "zelkharn", "zelkharn-outro",
    "level-28", "odravik", "odravik-outro",
    "level-29", "varnokh", "varnokh-outro",
)
DOCS = "docs/slate-block06-20261217"
PUBLIC = "frontend/public/story/suno-block06-20261217"
CAMPAIGN = "frontend/src/pages/story/robotCampaign.json"
SEQUENCE = "frontend/src/pages/story/storySequence.test.mjs"
CONTRACT = "frontend/scripts/original-media-contract.json"
INVENTORY = "docs/localization-20261209/media-inventory.json"
BRANCH = "codex/slate-block06-testnet-20261217"
WORKFLOW = ".github/workflows/slate-block06-playback.yml"
MEDIA_CHECKER = "frontend/scripts/localization-original-media.mjs"
MEDIA_TEST = "frontend/scripts/localization-original-media.test.mjs"
ASR_EVIDENCE_MANIFEST_SHA256 = "8517e916dc9c5d904d14742963826fdb700ab87997544238943675cd8ef416c0"
QA_PARENT = "efeb6f147bad3b38d58d9ae40f9a4d573ba890d2"
AUDIO_QA_PARENT = "c47ad6f3d360aa7def1b46f7efc5dd72f5a1c512"
QA_MANIFEST_SHA256 = "13919ca25f88bd59f099ad5b0c5d30393f606e19bfc880399927bbb879dc5914"
QA_RECEIPT_SHA256 = "33705e02d8cc8057ecbb1e6d4fb4d863341d6b0865f1d2e4df46805b9d77bd4a"
QA_HELPER = DOCS + "/qaPlaybackHost.mjs"
LOCALE_MANIFEST_SHA256 = "2f5b69f57a13cb6a67b599aaeac25b8030cab4ce4d299e4360caef727d58b5c1"
LOCALE_RECEIPT_SHA256 = "4afccaed5e1aee80e81e926632c20c1cc9574640d10c323028f614c57b72b158"
TRACE_DOC_SHA256 = {
    "trace-collector-revision.json": "1a894aea859d6d06b616aaab2406ff75b5f221eb5e49fa7d86bd3ac4fef185cf",
    "trace-collector-review.json": "932669c337bda958662eb966bfce24c7b3512b68c914317668776bb061a5662a",
    "trace-collector-source-receipt.json": "6ba50517f567b608de4a3d1b61d44eb83c3bc42974e22f0238c341e55e0e1fe7",
    "trace-collector-host-tests.tap": "1c9ef4cd28cad86963087b14392cefa359a6c75e6cd44dcaccf9876c98085a33",
    "trace-collector-host-test-result.json": "b29f2b314315a4f50973780a28f0b3218cb1073cf0fc410089ecd87431f604e0",
    "trace-collector-README.md": "7c9755eea1ed69715e653f9ca792b1aed38eee23c99b24d9c1e7fd53734db671",
}
VM_BINDING_PATH = "frontend/scripts/localization-browser-layout.test.mjs"
VM_BINDING_RECEIPT_SHA256 = "c3962389317336c896dcae1b39af1c03467027dd79e5efa7f00743755b1446e0"
REVIEWED_QA_PROOF_FILES = {
    DOCS + "/qa-controlled-tests.tap": "e4d5f482bf151939d635ae0142e3e476369338b5e8049d5157d732986db5e9e2",
    DOCS + "/locale-diagnostic-host-tests.log": "b7ff64330524250c0712ec9f31103958630bf1594824da9b14f0a64911327e63",
    DOCS + "/trace-collector-host-tests.tap": TRACE_DOC_SHA256["trace-collector-host-tests.tap"],
}
QA_DATES = ("20261212", "20261215", "20261215", "20261216", "20261217", "20261217")
REVIEW_METHOD = ("Original-speed 48 kHz stereo contiguous source intervals, source-specific guarded squared music fades, "
                "explicitly measured music-only overlaps and optional digital-silence padding; complete source retention, "
                "canonical word alignment, exact pre-encode PCM hashes, decoded sample lengths and SNR >= 35 dB.")
REVIEW_REASON = ("User-supplied Block 06 English Suno narration replaces this exact Level 25–29 scene at original 48 kHz stereo and rate 1. "
                "Every original source frame is retained at least once and each aligned speech interval exactly once; only the explicitly "
                "documented music-only transition intervals overlap. Source-specific guarded squared fades and optional digital-silence "
                "padding follow the fresh ending review. Separate verification binds all 655 canonical tokens and 71 groups to documented "
                "source-alignment estimates, exact PCM transforms, output lengths and byte hashes. All nineteen localized text alternatives "
                "remain unchanged. Recognition uncertainty remains for the shared hearing review; machine transcription and source-sample "
                "verification are not personal listening approval.")


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def git(*args: str) -> bytes:
    return subprocess.run(["git", *args], cwd=ROOT, check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout


def before_bytes(path: str) -> bytes:
    return git("show", f"{BASE}:{path}")


def before_json(path: str):
    return json.loads(before_bytes(path))


def current_json(path: str):
    return json.loads((ROOT / path).read_bytes())


def blob_hash(value: bytes) -> str:
    return hashlib.sha1(f"blob {len(value)}\0".encode() + value).hexdigest()


def expected_replacement_review() -> dict:
    return {"date": "2026-12-17", "sourceSha256": SOURCE_SHA256,
            "manifest": DOCS + "/media-manifest.json",
            "verification": DOCS + "/media-verification.json", "method": REVIEW_METHOD,
            "machineTranscriptionIsNotListeningAcceptance": True, "listeningClaim": False}


def expected_replacement_summary(manifest: dict, verification: dict) -> dict:
    overlap_samples = sum(item["duplicatedMusicSamples"] for item in manifest["musicOnlyOverlaps"])
    codec_counts = {}
    for clip in manifest["clips"]:
        codec_counts[clip["codec"]] = codec_counts.get(clip["codec"], 0) + 1
    return {
        "date": "2026-12-17", "sceneCount": 15, "sourceSha256": SOURCE_SHA256,
        "mediaVerificationPassed": True,
        "minimumMeasuredSnrDb": min(item["snrDb"] for item in verification["clips"] if item["snrDb"] is not None),
        "scope": ("Only Slates 072–086 / Level 25–29 active narration URLs, durations and word timestamps change. "
                  "All 655 canonical words, 71 groups, all nineteen localized text alternatives, the campaign opening, "
                  "Blocks 01–05, other narration, authorization, gameplay and raster artwork remain unchanged."),
        "musicOnlyOverlapCount": len(manifest["musicOnlyOverlaps"]),
        "musicOnlyOverlapSamples": overlap_samples, "musicOnlyOverlapSeconds": overlap_samples / SR,
        "musicOnlyOverlaps": manifest["musicOnlyOverlaps"],
        "outputCodecCounts": codec_counts, "endingReview": manifest["endingReview"],
        "verification": DOCS + "/media-verification.json",
        "limitations": ("Independent machine recognition and acoustic word estimates do not establish exact pronunciation or human hearing "
                        "approval. The complete original source is preserved under the documented transforms; source-specific recognition "
                        "and ending uncertainties remain for the shared hearing review. Browser acceptance and publication are recorded separately."),
        "listeningClaim": False,
    }


def canonical(scene: dict) -> list:
    return [(group["kind"], [word["text"] for word in group["words"]])
            for group in scene["timing"]["groups"]]


def without_audio_times(scene: dict) -> dict:
    value = copy.deepcopy(scene)
    value["audio"] = None
    value["timing"]["duration"] = None
    for group in value["timing"]["groups"]:
        for word in group["words"]:
            word["start"] = word["end"] = None
    return value


def scene_spans(value: bytes) -> dict[str, bytes]:
    starts = list(re.finditer(rb'^  "([^"\n]+)": \{', value, re.M))
    require(len(starts) == 149, "Unexpected raw campaign scene boundaries")
    return {match.group(1).decode(): value[match.start():
            starts[index + 1].start() if index + 1 < len(starts) else len(value) - 2]
            for index, match in enumerate(starts)}


def verify_campaign_raw(before: bytes, current: bytes) -> None:
    old_spans, new_spans = scene_spans(before), scene_spans(current)
    require(list(old_spans) == list(new_spans), "Raw campaign scene order changed")
    # Restore exactly the permitted scalar values. Every other original byte,
    # including punctuation, token spelling, grouping and formatting, must match.
    scalar = re.compile(rb'"audio": "[^"\n]+"|"(?:duration|start|end)": ?-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?')
    restored = current
    for scene in SCENES:
        old = list(scalar.finditer(old_spans[scene]))
        new = list(scalar.finditer(new_spans[scene]))
        require(len(old) == len(new), f"Mutable scalar count changed: {scene}")
        for left, right in zip(old, new):
            require(left.group().split(b":", 1)[0] == right.group().split(b":", 1)[0],
                    f"Mutable scalar order changed: {scene}")
        values = iter(match.group() for match in old)
        span = scalar.sub(lambda _: next(values), new_spans[scene])
        require(span == old_spans[scene], f"Non-media raw campaign bytes changed: {scene}")
        require(restored.count(new_spans[scene]) == 1, "Ambiguous raw scene span")
        restored = restored.replace(new_spans[scene], span, 1)
    require(restored == before, "Unrelated raw campaign bytes changed")


def expected_sequence_test(before: bytes, clips: list[dict]) -> bytes:
    """Only three bounded additions/adaptations; retain all previous assertions."""
    text = before.decode()
    additions = "".join(
        f"    [{level}, {{ block: '06', date: '20261217', briefing: '{SCENES[(level-25)*3]}', "
        f"intro: '{SCENES[(level-25)*3+1]}', outro: '{SCENES[(level-25)*3+2]}' }}],\n"
        for level in range(25, 30))
    anchor = "    [24, { block: '05', date: '20261217', briefing: 'level-24', intro: 'korzeth', outro: 'korzeth-outro' }],\n"
    require(text.count(anchor) == 1, "Published handoff test anchor changed")
    text = text.replace(anchor, anchor + additions, 1)
    anchor = "        const extension = scene === 'valdrek-outro' ? 'wav' : 'mp3';\n"
    replacement = ("        const extension = scene === 'valdrek-outro' ? 'wav'\n"
                   "          : replacement.block === '06' ? reviewedBlock06.get(scene) : 'mp3';\n")
    require(text.count(anchor) == 1, "Published extension assertion changed")
    text = text.replace(anchor, replacement, 1)
    anchor = "  const replacements = new Map([\n"
    replacement = ("  const block06Manifest = JSON.parse(readFileSync(new URL('../../../../docs/slate-block06-20261217/media-manifest.json', import.meta.url), 'utf8'));\n"
                   "  const reviewedBlock06 = new Map(block06Manifest.clips.map(clip => [clip.scene, clip.path.split('.').at(-1)]));\n"
                   "  assert.equal(reviewedBlock06.size, 15);\n" + anchor)
    require(text.count(anchor) == 1, "Published replacements map changed")
    text = text.replace(anchor, replacement, 1)
    anchor = "      'valdrek-outro', 'level-24', 'korzeth', 'korzeth-outro'] },\n"
    addition = ("    { block: '06', date: '20261217', scenes: ['level-25', 'thervoss', 'thervoss-outro', 'level-26', 'akraveth',\n"
                "      'akraveth-outro', 'level-27', 'zelkharn', 'zelkharn-outro', 'level-28', 'odravik',\n"
                "      'odravik-outro', 'level-29', 'varnokh', 'varnokh-outro'] },\n")
    require(text.count(anchor) == 1, "Published imported-block list changed")
    text = text.replace(anchor, anchor + addition, 1)
    anchor = "      const extension = block === '05' && scene === 'valdrek-outro' ? 'wav' : 'mp3';\n"
    replacement = ("      const extension = block === '05' && scene === 'valdrek-outro' ? 'wav'\n"
                   "        : block === '06' ? clip.path.split('.').at(-1) : 'mp3';\n")
    require(text.count(anchor) == 1, "Published imported path assertion changed")
    text = text.replace(anchor, replacement, 1)
    return text.encode()


def reviewed_asr_proof_paths() -> set[str]:
    """Permit only the exact fresh reviewed 49-file evidence set, never caches."""
    import numpy as np

    manifest_bytes = (ROOT / DOCS / "evidence-manifest.json").read_bytes()
    require(hashlib.sha256(manifest_bytes).hexdigest() == ASR_EVIDENCE_MANIFEST_SHA256,
            "Fresh exact ASR evidence manifest identity differs")
    manifest = json.loads(manifest_bytes)
    require(manifest["sourceSha256"] == SOURCE_SHA256 and len(manifest["files"]) == 49,
            "ASR proof membership/source identity differs")
    paths = set()
    for item in manifest["files"]:
        name = item["path"]
        require(not Path(name).is_absolute() and ".." not in Path(name).parts
                and name not in paths, "Unsafe or duplicated ASR evidence path")
        file = ROOT / DOCS / name
        require(file.is_file() and not file.is_symlink(), f"ASR proof must be regular: {name}")
        value = file.read_bytes()
        require(len(value) == item["bytes"] and hashlib.sha256(value).hexdigest() == item["sha256"],
                f"Exact ASR proof bytes differ: {name}")
        paths.add(name)
    proof = current_json(DOCS + "/acoustic-feature-proof.json")
    require(proof["sourceSha256"] == SOURCE_SHA256 and len(proof["files"]) == 2,
            "Acoustic feature evidence source/count differs")
    for item in proof["files"]:
        name = item["file"]
        require(name in ("acoustic-features-bare.npz", "acoustic-features-context.npz") and name in paths,
                "Unexpected binary acoustic proof")
        evidence = current_json(DOCS + "/" + item["evidence"])
        provenance = evidence["provenance"]
        require(evidence["sourceSha256"] == SOURCE_SHA256 and provenance["sourceSampleRate"] == SR
                and provenance["recognitionSampleRate"] == 16_000,
                "Feature source/rate identity is not documented")
        with np.load(ROOT / DOCS / name, allow_pickle=False) as arrays:
            require(set(arrays.files) == {"features", "encoder_input"}, "Unexpected feature archive contents")
            for key, hash_key, shape_key in (("features", "featuresSha256", "shape"),
                                              ("encoder_input", "encoderInputSha256", "encoderInputShape")):
                value = arrays[key]
                require(value.dtype == np.dtype("float32") and np.isfinite(value).all()
                        and list(value.shape) == item[shape_key], "Acoustic proof must be finite float32 numeric arrays")
                digest = hashlib.sha256(np.ascontiguousarray(value, dtype="<f4").tobytes()).hexdigest()
                require(digest == item[hash_key] == provenance["features"][
                    "sha256" if key == "features" else "encoderInputSha256"],
                    "Acoustic arrays differ from the actual recorded alignment inputs")
    return {DOCS + "/" + name for name in paths}


def reviewed_qa_harness_paths() -> set[str]:
    """Allow only the frozen minimal playback revision; preserve every old audio gate."""
    manifest_bytes = (ROOT / DOCS / "qa-patch-review.json").read_bytes()
    receipt_bytes = (ROOT / DOCS / "qa-harness-review.json").read_bytes()
    require(hashlib.sha256(manifest_bytes).hexdigest() == QA_MANIFEST_SHA256
            and hashlib.sha256(receipt_bytes).hexdigest() == QA_RECEIPT_SHA256,
            "Reviewed QA manifest/receipt identity differs")
    manifest, receipt = json.loads(manifest_bytes), json.loads(receipt_bytes)
    require(manifest["schemaVersion"] == 1 and manifest["baselineCommit"] == AUDIO_QA_PARENT
            and manifest["publishedBaselineCommit"] == BASE,
            "QA mitigation baseline provenance differs")
    require(receipt["passed"] is True and receipt["baselineCommit"] == AUDIO_QA_PARENT
            and receipt["proposalManifestSha256"] == QA_MANIFEST_SHA256
            and receipt["noProductAudioChange"] is True and receipt["acceptanceGatesUnchanged"] is True,
            "Independent QA review does not bind the exact proposal")
    expected = {f"docs/slate-block{number:02d}-{date}/{name}"
                for number, date in enumerate(QA_DATES, 1)
                for name in ("verify_browser_playback.mjs", "browser-fixture.tsx")} | {QA_HELPER}
    files = manifest["sourceFiles"]
    require(len(files) == 13 and {item["path"] for item in files} == expected,
            "Only 12 reviewed QA edits and the reviewed shared QA helper are allowed")
    by_path = {item["path"]: item for item in files}
    for path, item in by_path.items():
        file = ROOT / path
        require(file.is_file() and not file.is_symlink(), f"QA source must be regular: {path}")
        value = file.read_bytes()
        require(hashlib.sha256(value).hexdigest() == item["sha256"], f"Reviewed QA bytes differ: {path}")
        old = git("show", f"{AUDIO_QA_PARENT}:{path}")
        require(hashlib.sha256(old).hexdigest() == item["baselineSha256"], f"QA parent bytes differ: {path}")
        if path.endswith("verify_browser_playback.mjs"):
            # Compare mandatory gates directly with their original reviewed
            # source, even though this revision is based on the failed rich QA.
            original = git("show", f"{QA_PARENT}:{path}") if path.startswith(DOCS + "/") else before_bytes(path)
            before, after = original.decode(), value.decode()
            def gate(text):
                start = "assert.ok(ended && fade && finish && returning,"
                require(text.count(start) == 1, "Exactly one original acceptance block is required")
                first = text.index(start)
                last = text.index("entry.passed = true;", first) + len("entry.passed = true;")
                return "\n".join(line.strip() for line in text[first:last].splitlines()).strip()
            require(gate(before) == gate(after), f"Mandatory old playback gates changed: {path}")
            pattern = r"const scenes = [\s\S]*?;"
            require(re.findall(pattern, before) == re.findall(pattern, after), f"Required scenes changed: {path}")
            require(re.findall(r"requiredCases: (\d+)", before) == re.findall(r"requiredCases: (\d+)", after),
                    f"Required case count changed: {path}")
            require(after.count("runPlaybackCases({ engine, scenes, chromiumConcurrency: 3,") == 1,
                    "Every checker must use the reviewed exact-once QA host with three Chromium workers")
    supporting = manifest["supportingFiles"]
    expected_supporting = {DOCS + "/" + name for name in (
        "QA-ISOLATION.md", "QA-MINIMAL-OBSERVERS.md", "README.md", "qa-controlled-tests.tap",
        "qa-controlled-validation.json", "qa-playback-policy.json", "qa-source-durations.json",
        "qa-tests/acceptance-gates.test.mjs", "qa-tests/browser-lifecycle.test.mjs", "qa-tests/fixture-lifecycle.test.mjs")}
    require(len(supporting) == 10 and {item["path"] for item in supporting} == expected_supporting,
            "Expected exactly ten reviewed supporting policy/duration/test/proof files")
    for item in supporting:
        path = item["path"]
        require(hashlib.sha256((ROOT / path).read_bytes()).hexdigest() == item["sha256"],
                f"Reviewed supporting QA bytes differ: {path}")
        if item["baselineSha256"] is None:
            require(not git("ls-tree", "-r", "--name-only", AUDIO_QA_PARENT, "--", path),
                    f"New supporting QA evidence already existed: {path}")
        else:
            require(hashlib.sha256(git("show", f"{AUDIO_QA_PARENT}:{path}")).hexdigest() == item["baselineSha256"],
                    f"Supporting QA parent differs: {path}")
    policy = current_json(DOCS + "/qa-playback-policy.json")
    require(policy["status"] == "reviewed-fixed-mode" and policy["webkitMode"] == "shared-browser-sequential-webkit"
            and policy["allowedFixedModes"] == ["shared-browser-sequential-webkit"]
            and policy["chromiumMode"] == "shared-browser-three-workers" and policy["chromiumWorkers"] == 3
            and policy["adaptiveRetries"] == 0 and policy["nativeDurationToleranceSamples"] == 4608,
            "Only the fixed reviewed cleanup-shared minimal playback policy is allowed")
    durations = current_json(DOCS + "/qa-source-durations.json")
    clips = [clip for number, date in enumerate(QA_DATES, 1)
             for clip in current_json(f"docs/slate-block{number:02d}-{date}/media-manifest.json")["clips"]]
    require(durations["sampleRate"] == SR and durations["channels"] == 2
            and durations["sourceBaselineCommit"] == AUDIO_QA_PARENT
            and durations["decodedClips"] == len(durations["clips"]) == len(clips) == 86
            and [row["scene"] for row in durations["clips"]] == [clip["scene"] for clip in clips],
            "Complete independent source-duration evidence must bind all 86 recordings in order")
    campaign = current_json(CAMPAIGN)
    for row, clip in zip(durations["clips"], clips):
        require(row["path"] == clip["path"] and row["sha256"] == clip["sha256"]
                == hashlib.sha256((ROOT / clip["path"]).read_bytes()).hexdigest()
                and row["independentlyDecodedOutputSamples"] == row["manifestOutputSamples"]
                == row["authoredDurationSamples"] == clip["outputSamples"]
                == round(campaign[clip["scene"]]["timing"]["duration"] * SR),
                f"Full decoded/authored/manifest/actual source binding differs: {clip['scene']}")
    new06 = (ROOT / DOCS / "verify_browser_playback.mjs").read_text()
    table = re.search(r"const priorHarnessHashes = (\{[\s\S]*?\n\});", new06)
    require(table is not None, "Missing explicit prior QA revision hash bindings")
    actual_pins = json.loads(table.group(1))
    expected_pins = {}
    for number, date in enumerate(QA_DATES[:5], 1):
        workflow = f".github/workflows/slate-block{number:02d}-playback.yml"
        require((ROOT / workflow).read_bytes() == before_bytes(workflow), f"Published QA workflow changed: {workflow}")
        expected_pins[workflow] = hashlib.sha256(before_bytes(workflow)).hexdigest()
        for name in ("browser-fixture.tsx", "verify_browser_playback.mjs"):
            path = f"docs/slate-block{number:02d}-{date}/{name}"
            expected_pins[path] = by_path[path]["sha256"]
    require(actual_pins == expected_pins, "Prior harness pins do not bind exact reviewed QA sources/unchanged workflows")
    require("priorHarnessPreserved" not in new06 and "historical fixtures immutable" not in new06.lower(),
            "The intentional QA revision cannot claim historical harness byte preservation")
    return expected


def verify_native_layout_vm_binding() -> dict:
    """Allow exactly the renamed host diagnostic owner in one unit-test VM."""
    before = before_bytes(VM_BINDING_PATH)
    require(before == git("show", f"{QA_PARENT}:{VM_BINDING_PATH}"), "Test VM parent differs from published base")
    old = b"activeScanDiagnostic: undefined, name:"
    new = b"activeLocaleDiagnostic: undefined, name:"
    require(before.count(old) == 1, "Expected exactly one original test VM diagnostic binding")
    expected = before.replace(old, new, 1)
    require((ROOT / VM_BINDING_PATH).read_bytes() == expected,
            "Layout test may change only by the exact single diagnostic VM key rename")
    require(hashlib.sha256(before).hexdigest() == "83d74e68dfbb0c313ea4a6833614fc8015ce5fcd0a0cf1982e8e64a3b5ee3f4c"
            and hashlib.sha256(expected).hexdigest() == "7e1c9f68587e2fc43dee646b9be4b2106ecaed7942f1f74fafb2d0f40a522e34",
            "Reviewed test VM source identity differs")
    receipt_bytes = (ROOT / DOCS / "qa-vm-binding-review.json").read_bytes()
    require(hashlib.sha256(receipt_bytes).hexdigest() == VM_BINDING_RECEIPT_SHA256,
            "Exact VM binding review witness identity differs")
    receipt = json.loads(receipt_bytes)
    require(receipt["path"] == VM_BINDING_PATH and receipt["singleExactTestVmBindingRename"] is True
            and receipt["allAssertionsAndOtherBytesUnchanged"] is True
            and receipt["beforeSha256"] == hashlib.sha256(before).hexdigest()
            and receipt["afterSha256"] == hashlib.sha256(expected).hexdigest(),
            "VM binding review does not bind exact source bytes")
    return {"path": VM_BINDING_PATH, "baselineSha256": hashlib.sha256(before).hexdigest(),
            "sha256": hashlib.sha256(expected).hexdigest(), "singleExactTestVmBindingRename": True,
            "allAssertionsAndOtherBytesUnchanged": True, "reviewReceiptSha256": VM_BINDING_RECEIPT_SHA256}


def reviewed_trace_collector_revision() -> dict:
    """Bind only the reviewed fixed collector, with no inherited matrix approval."""
    for name, expected_hash in TRACE_DOC_SHA256.items():
        file = ROOT / DOCS / name
        require(file.is_file() and not file.is_symlink()
                and hashlib.sha256(file.read_bytes()).hexdigest() == expected_hash,
                f"Exact reviewed trace collector proof differs: {name}")
    manifest = current_json(DOCS + "/trace-collector-revision.json")
    receipt = current_json(DOCS + "/trace-collector-review.json")
    source = current_json(DOCS + "/trace-collector-source-receipt.json")
    policy = {"categories": ["devtools.timeline"], "bufferKiB": 32768,
              "flushMs": 8000, "maxTraceBytes": 16 * 1024 * 1024}
    require(manifest["schemaVersion"] == 1 and manifest["baseCommit"] == AUDIO_QA_PARENT
            and manifest["selectedProfile"] == "timeline-32m-8s" and manifest["selectedPolicy"] == policy
            and manifest["diagnosticFreezeSha256"] == "148f8851cad7d16471969a231806af7a82767f04ade9868f12ba1d3ce9fb72e9"
            and manifest["legacyCallerDefaultsUnchanged"] is True and manifest["nativeNineHelpersUnchanged"] is True,
            "Only the measured and independently reviewed fixed trace policy is permitted")
    require(receipt["passed"] is True and receipt["baselineCommit"] == AUDIO_QA_PARENT
            and receipt["proposalManifestSha256"] == TRACE_DOC_SHA256["trace-collector-revision.json"]
            and receipt["sourceReceiptSha256"] == TRACE_DOC_SHA256["trace-collector-source-receipt.json"]
            and receipt["noProductAudioChange"] is True and receipt["acceptanceGatesUnchanged"] is True
            and receipt["finalFull57CollectorQualification"] is False,
            "Independent trace collector source review does not bind exact current proposal")
    expected = {"frontend/scripts/" + name for name in (
        "localization-browser.mjs", "localization-browser-stall-diagnostic.mjs",
        "localization-browser-stall-diagnostic.test.mjs", "localization-browser-locale-diagnostic.mjs",
        "localization-browser-locale-diagnostic.test.mjs")}
    require(len(manifest["files"]) == len(manifest["baseFiles"]) == 5
            and {item["path"] for item in manifest["files"]} == expected
            and {item["path"] for item in manifest["baseFiles"]} == expected,
            "Fixed trace revision must contain exactly the five reviewed QA sources")
    for item in manifest["baseFiles"]:
        value = git("show", f"{AUDIO_QA_PARENT}:{item['path']}")
        require(hashlib.sha256(value).hexdigest() == item["sha256"] and len(value) == item["bytes"],
                f"C47 collector source identity differs: {item['path']}")
    for item in manifest["files"]:
        file = ROOT / item["path"]
        require(file.is_file() and not file.is_symlink(), f"Collector QA source must be regular: {item['path']}")
        value = file.read_bytes()
        require(hashlib.sha256(value).hexdigest() == item["sha256"] and len(value) == item["bytes"],
                f"Fixed collector QA source differs: {item['path']}")
    require(len(manifest["protectedNativeHelpers"]) == 9, "Expected nine original native acceptance helpers")
    for item in manifest["protectedNativeHelpers"]:
        baseline = git("show", f"{AUDIO_QA_PARENT}:{item['path']}")
        require(hashlib.sha256(baseline).hexdigest() == item["sha256"]
                and (ROOT / item["path"]).read_bytes() == baseline,
                f"Original native acceptance implementation changed: {item['path']}")
    entrypoint = (ROOT / "frontend/scripts/localization-browser.mjs").read_bytes()
    constant = b"        collectorProfile: 'timeline-32m-8s',\n"
    require(entrypoint.count(constant) == 1 and b"CRYPTOID_BROWSER_TRACE_COLLECTOR_PROFILE" not in entrypoint
            and entrypoint.replace(constant, b"", 1)
                == git("show", f"{AUDIO_QA_PARENT}:frontend/scripts/localization-browser.mjs"),
            "Entrypoint may add only the reviewed fixed collector constant")
    independent = source["independentAcceptance"]
    require(source["diagnosticOnly"] is True and source["releaseQualification"] is False
            and independent["independentDiagnosticPassed"] is True
            and independent["traceErrors"] == [] and independent["dataLossOccurred"] is False
            and independent["completionReceipt"] == {"dataLossOccurred": False, "streamProvided": True}
            and independent["actualLayouts"] == 280 and independent["categories"] == policy["categories"]
            and independent["bufferKiB"] == policy["bufferKiB"]
            and 0 <= independent["flushElapsedMs"] < independent["flushBudgetMs"] == policy["flushMs"]
            and source["independentAcceptanceSha256"] == manifest["actualIndependentDiagnosticAcceptanceSha256"]
                == "4a8c94d284bc34662622005962208ad430331573cf7b4c685f1767ce78cd695c"
            and independent["originalReceiptSha256"] == manifest["evidence"]["sha256"]
            and independent["sourceCommit"] == manifest["evidence"]["actualCiCheckout"]
            and source["artifact"]["digest"] == "sha256:" + independent["originalZipSha256"],
            "Fixed policy must retain the actual source-bound one-smoke no-loss evidence")
    tests = current_json(DOCS + "/trace-collector-host-test-result.json")
    require((tests["tests"], tests["passed"], tests["failed"]) == (34, 34, 0)
            and tests["nativeBrowserRun"] is False and tests["sourceFiles"] == manifest["files"]
            and tests["tapSha256"] == TRACE_DOC_SHA256["trace-collector-host-tests.tap"],
            "Collector controlled-test proof does not bind exact five current sources")
    return {"manifestSha256": TRACE_DOC_SHA256["trace-collector-revision.json"],
            "independentReviewSha256": TRACE_DOC_SHA256["trace-collector-review.json"],
            "sourceReceiptSha256": TRACE_DOC_SHA256["trace-collector-source-receipt.json"],
            "selectedProfile": "timeline-32m-8s", "selectedPolicy": policy,
            "exactSourcePaths": sorted(expected), "priorWholeLocaleRevisionSha256": LOCALE_MANIFEST_SHA256,
            "actualDiagnosticSmokeRunId": independent["runId"], "actualDiagnosticLayouts": 280,
            "actualDiagnosticFlushElapsedMs": independent["flushElapsedMs"],
            "finalFull57CollectorQualification": False, "releaseQualification": False,
            "nativeCauseOrProductFixClaim": False}


def reviewed_locale_diagnostic_paths() -> set[str]:
    """Pin the separate host-observer revision without weakening native gates."""
    manifest_bytes = (ROOT / DOCS / "locale-diagnostic-revision.json").read_bytes()
    receipt_bytes = (ROOT / DOCS / "locale-diagnostic-review.json").read_bytes()
    require(hashlib.sha256(manifest_bytes).hexdigest() == LOCALE_MANIFEST_SHA256
            and hashlib.sha256(receipt_bytes).hexdigest() == LOCALE_RECEIPT_SHA256,
            "Reviewed locale diagnostic manifest/receipt identity differs")
    manifest, receipt = json.loads(manifest_bytes), json.loads(receipt_bytes)
    require(manifest["parentCommit"] == QA_PARENT and receipt["baselineCommit"] == QA_PARENT
            and receipt["proposalManifestSha256"] == LOCALE_MANIFEST_SHA256
            and receipt["passed"] is True and receipt["noProductAudioChange"] is True
            and receipt["acceptanceGatesUnchanged"] is True,
            "Independent locale diagnostic review does not bind the exact proposal")
    expected = {"frontend/scripts/" + name for name in (
        "localization-browser.mjs", "localization-browser-stall-diagnostic.mjs",
        "localization-browser-stall-diagnostic.test.mjs", "localization-browser-locale-diagnostic.mjs",
        "localization-browser-locale-diagnostic.test.mjs")}
    require(len(manifest["files"]) == 5 and {item["path"] for item in manifest["files"]} == expected,
            "Only the five reviewed host-diagnostic QA sources are allowed")
    for item in manifest["files"]:
        path = item["path"]
        file = ROOT / path
        require(file.is_file() and not file.is_symlink(), f"Diagnostic QA source must be regular: {path}")
        # Preserve the earlier scope revision as provenance; current five bytes
        # are separately pinned by reviewed_trace_collector_revision().
        value = git("show", f"{AUDIO_QA_PARENT}:{path}")
        require(hashlib.sha256(value).hexdigest() == item["proposedSha256"]
                and len(value) == item["proposedBytes"], f"Reviewed diagnostic QA bytes differ: {path}")
        if item["beforeSha256"] is None:
            require(not git("ls-tree", "-r", "--name-only", QA_PARENT, "--", path),
                    f"New host diagnostic file already existed: {path}")
        else:
            old = git("show", f"{QA_PARENT}:{path}")
            require(hashlib.sha256(old).hexdigest() == item["beforeSha256"] and old == before_bytes(path),
                    f"Host diagnostic source parent differs from published base: {path}")
    protected = manifest["protectedAcceptanceHelpers"]
    require(len(protected) == 9, "Expected nine unchanged native acceptance helper files")
    for item in protected:
        require(hashlib.sha256(before_bytes(item["path"])).hexdigest() == item["sha256"],
                f"Published native acceptance identity differs: {item['path']}")
        if item["path"] == VM_BINDING_PATH:
            verify_native_layout_vm_binding()
        else:
            require((ROOT / item["path"]).read_bytes() == before_bytes(item["path"]),
                    f"Native layout/document/lifecycle/input/aggregate acceptance changed: {item['path']}")
    before = git("show", f"{QA_PARENT}:frontend/scripts/localization-browser.mjs")
    after = (ROOT / "frontend/scripts/localization-browser.mjs").read_bytes()
    marker = b"    const lifecycle = await browserScope('locale', entry, async () => {"
    require(before.count(marker) == after.count(marker) == 1
            and before[before.index(marker):] == after[after.index(marker):],
            "Original locale operation, cleanup, diagnostics or completion gates changed")
    return expected


def verify_qa_test_wiring() -> dict:
    path = "frontend/package.json"
    before = before_bytes(path)
    require(before == git("show", f"{QA_PARENT}:{path}"), "Package parent differs from published base")
    anchor = b"scripts/localization-browser-stall-diagnostic.test.mjs"
    replacement = anchor + b" scripts/localization-browser-locale-diagnostic.test.mjs"
    require(before.count(anchor) == 1, "Expected exactly one existing diagnostic test token")
    expected = before.replace(anchor, replacement, 1)
    require((ROOT / path).read_bytes() == expected,
            "Package may change only by the exact additional host-wrapper test token")
    return {"path": path, "baselineSha256": hashlib.sha256(before).hexdigest(),
            "sha256": hashlib.sha256(expected).hexdigest(),
            "exactSingleTestTokenInsertion": True, "dependenciesAndAllOtherPackageBytesUnchanged": True}


def verify_repo_scope(clips: list[dict], extra_mutable: set[str]) -> list[str]:
    mutable = {CAMPAIGN, SEQUENCE, CONTRACT, INVENTORY, "vercel.json"} | extra_mutable
    changed = git("diff", "--name-only", BASE, "--").decode().splitlines()
    new = git("ls-files", "--others", "--exclude-standard").decode().splitlines()
    outputs = {clip["path"] for clip in clips}
    exact_asr_proof = reviewed_asr_proof_paths()
    for path, expected_hash in REVIEWED_QA_PROOF_FILES.items():
        require(hashlib.sha256((ROOT / path).read_bytes()).hexdigest() == expected_hash,
                f"Exact reviewed QA proof output differs: {path}")
    for path in set(changed + new):
        allowed_doc = path.startswith(DOCS + "/") and Path(path).suffix in {
            ".py", ".json", ".txt", ".md", ".tsx", ".mjs"}
        require(path in mutable or path == WORKFLOW or path in outputs or allowed_doc or path in exact_asr_proof or path in REVIEWED_QA_PROOF_FILES,
                f"File outside bounded Block 06 scope changed/added: {path}")
        file = ROOT / path
        require(file.is_file() and not file.is_symlink(), f"Changed path must be a regular file: {path}")
    require(not git("diff", "--name-only", "--diff-filter=D", BASE, "--"),
            "No published file may be removed")
    baseline_source = git("ls-tree", "-r", "--name-only", BASE, "--", "frontend/src").decode().splitlines()
    current_source = git("ls-files", "-co", "--exclude-standard", "--", "frontend/src").decode().splitlines()
    require(set(current_source) == set(baseline_source), "Runtime source membership changed")
    protected = [path for path in baseline_source if path not in (CAMPAIGN, SEQUENCE)]
    for path in protected:
        require((ROOT / path).read_bytes() == before_bytes(path),
                f"Runtime, translation, title, gameplay or authorization bytes changed: {path}")
    require((ROOT / SEQUENCE).read_bytes() == expected_sequence_test(before_bytes(SEQUENCE), clips),
            "Existing sequence tests changed beyond exact additive Block 06 coverage")
    return protected


def verify() -> dict:
    require(git("rev-parse", f"{BASE}^{{tree}}").decode().strip() == BASE_TREE,
            "Published baseline tree identity differs")
    manifest = current_json(DOCS + "/media-manifest.json")
    alignment = current_json(DOCS + "/alignment.json")
    verification = current_json(DOCS + "/media-verification.json")
    updates = current_json(DOCS + "/runtime-campaign-updates.json")
    source = manifest["source"]
    require(source["sha256"] == SOURCE_SHA256 and source["decodedSamples"] == SOURCE_FRAMES
            and source["libraryFileId"] == SOURCE_LIBRARY_ID
            and source["decodedFloat32leSha256"] == SOURCE_PCM_SHA256,
            "Manifest is not bound to the exact Block 06 upload")
    require(manifest["sampleRate"] == SR and manifest["channels"] == 2 and manifest["rate"] == 1,
            "Original 48 kHz stereo rate 1 must remain unchanged")
    clips = manifest["clips"]
    require(tuple(clip["scene"] for clip in clips) == SCENES,
            "Manifest must contain exactly 15 Block 06 scenes in slate order")
    require([clip["slate"] for clip in clips] == list(range(72, 87)), "Expected Slates 072–086")
    require(tuple(item["scene"] for item in alignment) == SCENES
            and tuple(updates) == SCENES, "Alignment/update membership/order differs")
    require([item["slate"] for item in alignment] == list(range(72, 87)), "Alignment slate order differs")
    require(len({clip["path"] for clip in clips}) == 15, "Duplicate output paths")
    actual_media = {path.relative_to(ROOT).as_posix() for path in (ROOT / PUBLIC).rglob("*")
                    if path.is_file() or path.is_symlink()}
    require(actual_media == {clip["path"] for clip in clips}, "Public directory must contain exactly 15 reviewed outputs")
    require(verification["passed"] is True and verification["sourceSha256"] == SOURCE_SHA256
            and verification["sampleRate"] == SR and verification["channels"] == 2
            and verification["minimumSnrDb"] == 35
            and verification["allOriginalSourceSamplesRetainedAtLeastOnce"] is True
            and verification["allAlignedSpeechIntervalsRetainedExactlyOnce"] is True
            and verification["preEncodePcmEquality"] is True,
            "Exact-source media verification must pass unchanged quality and retention gates")
    require(tuple(item["scene"] for item in verification["clips"]) == SCENES,
            "Media-verification clip membership differs")
    require(verification["musicOnlyOverlaps"] == manifest["musicOnlyOverlaps"]
            and verification["originalSourceSamples"] == SOURCE_FRAMES,
            "Declared source coverage/overlaps differ from exact measured verification")
    alignment_sha = hashlib.sha256((ROOT / DOCS / "alignment.json").read_bytes()).hexdigest()
    require(manifest["alignmentSha256"] == verification["alignmentSha256"] == alignment_sha,
            "Alignment evidence does not bind the exact reviewed bytes")
    require(verification["manifestSha256"] == hashlib.sha256((ROOT / DOCS / "media-manifest.json").read_bytes()).hexdigest()
            and verification["runtimeUpdatesSha256"] == hashlib.sha256((ROOT / DOCS / "runtime-campaign-updates.json").read_bytes()).hexdigest(),
            "Passed source verification does not bind exact current manifest/runtime-update bytes")
    require(verification["endingReviewSha256"] == manifest["endingReview"]["sha256"]
            == hashlib.sha256((ROOT / DOCS / "ending-review.json").read_bytes()).hexdigest()
            and verification["speechEnvelopeSha256"] == manifest["boundaryEnvelopesSha256"]
            == hashlib.sha256((ROOT / DOCS / "boundary-envelopes.json").read_bytes()).hexdigest(),
            "Fresh ending/speech-envelope review bytes differ from passed verification")
    before, current = before_json(CAMPAIGN), current_json(CAMPAIGN)
    require(len(before) == 149 and "campaign" not in before and list(before) == list(current),
            "149 continuation scenes and scene order must remain")
    by_scene = {clip["scene"]: clip for clip in clips}
    aligned = {item["scene"]: item for item in alignment}
    checks = {item["scene"]: item for item in verification["clips"]}
    formats = {}
    words = groups = 0
    for scene, old in before.items():
        new = current[scene]
        if scene not in SCENES:
            require(new == old, f"Unrelated campaign scene changed: {scene}")
            continue
        require(new != old and without_audio_times(new) == without_audio_times(old),
                f"Canonical text/groups/title/metadata changed or recording not replaced: {scene}")
        clip, item, check = by_scene[scene], aligned[scene], checks[scene]
        expected_level = 25 + SCENES.index(scene) // 3
        expected_kind = ("briefing", "intro", "outro")[SCENES.index(scene) % 3]
        require(old["level"] == item["level"] == expected_level and old["kind"] == item["kind"] == expected_kind,
                f"Level/kind handoff differs: {scene}")
        extension = Path(clip["path"]).suffix
        require(extension in (".mp3", ".wav") and clip["rate"] == 1,
                f"Unexpected reviewed output format/rate: {scene}")
        require(clip["codec"] == ("libmp3lame" if extension == ".mp3" else "pcm_s16le")
                and (extension != ".wav" or clip.get("floatSourceToPcm16Quantization") is True),
                f"Actual manifest codec/quantization review missing: {scene}")
        expected_path = f"{PUBLIC}/level-{expected_level}-{expected_kind}{extension}"
        require(clip["path"] == expected_path == "frontend/public/story/" + new["audio"],
                f"Runtime media path differs from actual reviewed output: {scene}")
        file = ROOT / expected_path
        require(file.is_file() and not file.is_symlink(), f"Output is not a regular file: {scene}")
        value = file.read_bytes()
        require(clip["sha256"] == hashlib.sha256(value).hexdigest(), f"Output hash differs: {scene}")
        probe = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(file)],
                                         check=True, stdout=subprocess.PIPE).stdout)["streams"]
        require(len(probe) == 1 and probe[0]["codec_type"] == "audio"
                and probe[0]["sample_rate"] == "48000" and probe[0]["channels"] == 2
                and probe[0]["codec_name"] == ("mp3" if extension == ".mp3" else "pcm_s16le"),
                f"Actual codec, sample rate or channels differ: {scene}")
        formats[scene] = probe[0]["codec_name"]
        require(new["timing"]["duration"] == round(clip["outputSamples"] / SR, 6)
                and round(new["timing"]["duration"] * SR) == clip["outputSamples"],
                f"Runtime duration does not cover complete export: {scene}")
        require(check["passed"] is True and check["path"] == clip["path"]
                and check["sha256"] == clip["sha256"]
                and check["expectedPcmSha256"] == clip["expectedPcmSha256"]
                and check["outputSamples"] == clip["outputSamples"]
                and check["codec"] == formats[scene] and check["decodedSampleCountMatches"] is True,
                f"Passed media verification is not bound to exact output/PCM/format: {scene}")
        require(set(updates[scene]) == {"audio", "timing"} and updates[scene] == {
            "audio": new["audio"], "timing": new["timing"]}, f"Runtime update binding differs: {scene}")
        timed_words = [word for group in new["timing"]["groups"] for word in group["words"]]
        require(len(timed_words) == len(item["words"]), f"Alignment token count differs: {scene}")
        previous_end = -1
        for word, source_word in zip(timed_words, item["words"]):
            require(word["text"] == source_word["expected"], f"Canonical alignment token differs: {scene}")
            for boundary in ("start", "end"):
                timestamp = word[boundary]
                require(type(timestamp) in (int, float) and math.isfinite(timestamp), f"Invalid timestamp: {scene}")
                expected = round(source_word[boundary] * SR) - clip["sourceStartSample"] + clip["leadPadSamples"]
                require(round(timestamp * SR) == expected, f"Runtime timestamp differs from exact source alignment: {scene}")
            require(0 <= previous_end <= word["start"] < word["end"] <= new["timing"]["duration"]
                    if previous_end >= 0 else 0 <= word["start"] < word["end"] <= new["timing"]["duration"],
                    f"Word times are invalid or overlap: {scene}")
            previous_end = word["end"]
        require(check["snrDb"] >= 35 if check["snrDb"] is not None else check["noiseIsZero"] is True,
                f"Output SNR below unchanged gate: {scene}")
        groups += len(new["timing"]["groups"])
        words += len(timed_words)
    require(words == 655 and groups == 71, "Expected all 655 canonical words and 71 groups")
    verify_campaign_raw(before_bytes(CAMPAIGN), (ROOT / CAMPAIGN).read_bytes())

    # Every old recording remains in the repository unchanged, including inactive
    # originals. Opening and the prior five blocks additionally retain inventory.
    prior_media = git("ls-tree", "-r", BASE, "--", "frontend/public/story").decode().splitlines()
    old_audio_count = 0
    for entry in prior_media:
        header, path = entry.split("\t", 1)
        if Path(path).suffix.lower() not in (".mp3", ".wav", ".ogg", ".m4a"):
            continue
        require(blob_hash((ROOT / path).read_bytes()) == header.split()[2], f"Published recording bytes changed: {path}")
        old_audio_count += 1
    old_inventory, new_inventory = before_json(INVENTORY), current_json(INVENTORY)
    old_contract, new_contract = before_json(CONTRACT), current_json(CONTRACT)
    require(len(old_inventory["audio"]) == len(new_inventory["audio"]) == 150,
            "Active narration inventory count changed")
    require(len(old_contract["entries"]) == len(new_contract["entries"]) == 360,
            "Original-media contract entry count changed")
    retained = []
    for old, new in zip(old_inventory["audio"], new_inventory["audio"]):
        require(old["scene"] == new["scene"], "Inventory order changed")
        if old["scene"] in SCENES:
            scene, clip = old["scene"], by_scene[old["scene"]]
            mutable = {"path", "gitBlob", "replacementReview"}
            require({k: v for k, v in old.items() if k not in mutable} ==
                    {k: v for k, v in new.items() if k not in mutable}, f"Inventory classification changed: {scene}")
            require(new["path"] == clip["path"] and new["gitBlob"] == blob_hash((ROOT / clip["path"]).read_bytes()),
                    f"Inventory output binding differs: {scene}")
            review = new["replacementReview"]
            require(review == expected_replacement_review(),
                    f"Target replacement review is not bound to Block 06 evidence: {scene}")
        else:
            require(old == new, f"Unrelated inventory entry changed: {old['scene']}")
            if old["scene"] == "campaign" or "/suno-block" in old["path"]:
                require(blob_hash((ROOT / old["path"]).read_bytes()) == old["gitBlob"], f"Prior reviewed audio changed: {old['path']}")
                retained.append(old["path"])
    for old, new in zip(old_contract["entries"], new_contract["entries"]):
        if old.get("kind") == "audio" and old.get("scene") in SCENES:
            scene, clip = old["scene"], by_scene[old["scene"]]
            mutable = {"path", "gitBlob", "sha256", "reason"}
            require({k: v for k, v in old.items() if k not in mutable} ==
                    {k: v for k, v in new.items() if k not in mutable}, f"Contract classification/review changed: {scene}")
            value = (ROOT / clip["path"]).read_bytes()
            require(new["path"] == clip["path"] and new["sha256"] == clip["sha256"] == hashlib.sha256(value).hexdigest()
                    and new["gitBlob"] == blob_hash(value), f"Contract output binding differs: {scene}")
            require(new["reason"] == REVIEW_REASON, f"New contract review reason differs: {scene}")
        else:
            require(old == new, f"Unrelated original-media contract entry changed: {old['path']}")
    old_contract.pop("entries"), new_contract.pop("entries")
    require(old_contract == new_contract, "Original-media contract metadata changed")
    old_inventory.pop("audio"), new_inventory.pop("audio")
    require("block06Replacement" not in old_inventory, "Baseline already contains Block 06")
    summary = new_inventory.pop("block06Replacement")
    require(new_inventory == old_inventory, "Prior media-inventory review history or metadata changed")
    require(summary == expected_replacement_summary(manifest, verification),
            "Block 06 summary must bind exact passed media measurements")
    require(len(retained) == 72, "Expected opening and all 71 prior-block recordings")
    before_vercel, current_vercel = before_json("vercel.json"), current_json("vercel.json")
    require(BRANCH not in before_vercel["git"]["deploymentEnabled"], "Baseline already contains branch flag")
    before_vercel["git"]["deploymentEnabled"] = {BRANCH: False, **before_vercel["git"]["deploymentEnabled"]}
    require(current_vercel == before_vercel, "Vercel change must be exactly one new branch=false entry")
    expected_vercel = before_bytes("vercel.json").replace(b'    "deploymentEnabled": {\n',
        ('    "deploymentEnabled": {\n      "' + BRANCH + '": false,\n').encode(), 1)
    require((ROOT / "vercel.json").read_bytes() == expected_vercel, "Unrelated Vercel bytes changed")
    # A fresh exact codec allowance is required only if this actual manifest uses
    # WAV. Its fixed patch is checked separately when the source-specific codec
    # review establishes that necessity; no Block 05 exception is transferred.
    wav_scenes = [scene for scene in SCENES if formats[scene] == "pcm_s16le"]
    require(not wav_scenes, "Block 06 WAV requires a fresh exact reviewed checker patch")
    qa_paths = reviewed_qa_harness_paths()
    trace_collector = reviewed_trace_collector_revision()
    locale_qa_paths = reviewed_locale_diagnostic_paths()
    qa_vm_binding = verify_native_layout_vm_binding()
    qa_test_wiring = verify_qa_test_wiring()
    protected = verify_repo_scope(clips, qa_paths | locale_qa_paths | {qa_test_wiring["path"], qa_vm_binding["path"]})
    return {
        "schemaVersion": 1, "baselineCommit": BASE, "baselineTree": BASE_TREE,
        "sourceSha256": SOURCE_SHA256, "changedScenes": list(SCENES),
        "canonicalWordCount": words, "canonicalGroupCount": groups,
        "canonicalTextAndGroupStructureUnchanged": True,
        "rawCampaignBytesUnchangedOutsidePermittedMediaScalars": True,
        "otherCampaignScenesUnchanged": 134, "campaignOpeningDataUnchanged": True,
        "runtimeSourceFileMembershipUnchanged": True,
        "allRuntimeWordTimestampsMatchSourceAlignment": True,
        "byteIdenticalRuntimeTranslationAndTitleFiles": protected,
        "byteIdenticalOpeningAndPriorBlockAudio": retained,
        "byteIdenticalPublishedAudioFileCount": old_audio_count,
        "priorOriginalMediaEntriesAndReviewHistoryUnchanged": True,
        "allRepositoryChangesWithinExactBlock06Allowlist": True,
        "newBranchAutomaticDeploymentDisabledOnly": True,
        "actualReviewedOutputCodecs": formats,
        "qaOnlyHarnessRevision": {"baselineCommit": AUDIO_QA_PARENT, "manifestSha256": QA_MANIFEST_SHA256,
                                  "independentReviewSha256": QA_RECEIPT_SHA256,
                                  "reviewedSourceCount": 13, "supportingFileCount": 10,
                                  "fixedWebkitMode": "shared-browser-sequential-webkit", "webkitWorkers": 1,
                                  "chromiumWorkers": 3, "adaptiveRetries": 0,
                                  "fullSourceDurationClipsBound": 86, "maximumNativeDurationDifferenceSamples": 4608,
                                  "productFixClaim": False},
        "originalMandatoryPlaybackAssertionsUnchanged": True,
        "exactQaTestCiWiring": qa_test_wiring,
        "exactNativeLayoutTestVmBinding": qa_vm_binding,
        "reviewedQaSourcePathCount": 20,
        "publishedQAWorkflowsAndNativeAcceptanceImplementationsUnchanged": True,
        "reviewedFixedTraceCollectorRevision": trace_collector,
        "reviewedWholeLocaleDiagnosticRevision": {"manifestSha256": LOCALE_MANIFEST_SHA256,
            "independentReviewSha256": LOCALE_RECEIPT_SHA256, "exactSourcePaths": sorted(locale_qa_paths),
            "supersededByFixedCollector": True, "nativeCauseOrProductFixClaim": False},
        "listeningClaim": False, "passed": True,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--root", type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    global ROOT
    if args.root:
        ROOT = args.root.resolve()
    try:
        report = verify()
    except (KeyError, OSError, ValueError, TypeError, ImportError, StopIteration, subprocess.CalledProcessError) as error:
        report = {"schemaVersion": 1, "baselineCommit": BASE, "passed": False, "error": str(error)}
    encoded = json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(encoded, encoding="utf-8")
    sys.stdout.write(encoded)
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
