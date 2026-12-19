#!/usr/bin/env python3
"""Verify the bounded Block 05 integration against the published Testnet base.

Read-only. No recognition, listening, physical-device or deployment claim.
Run from any directory; use --report to save the result.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
BASE = "c52d0278801ad6f14c0ef5df872f6b5750a4143c"
SCENES = (
    "level-20", "vorathen", "vorathen-outro",
    "level-21", "drazkell", "drazkell-outro",
    "level-22", "nethrava", "nethrava-outro",
    "level-23", "valdrek", "valdrek-outro",
    "level-24", "korzeth", "korzeth-outro",
)
CAMPAIGN = "frontend/src/pages/story/robotCampaign.json"
CONTRACT = "frontend/scripts/original-media-contract.json"
INVENTORY = "docs/localization-20261209/media-inventory.json"


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def git(*args: str) -> bytes:
    result = subprocess.run(["git", *args], cwd=ROOT, check=True,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return result.stdout


def before_bytes(path: str) -> bytes:
    return git("show", f"{BASE}:{path}")


def before_json(path: str):
    return json.loads(before_bytes(path))


def current_json(path: str):
    return json.loads((ROOT / path).read_bytes())


def blob_hash(value: bytes) -> str:
    return hashlib.sha1(f"blob {len(value)}\0".encode() + value).hexdigest()


def without_audio_times(scene: dict) -> dict:
    """Keep every key, text token and group; allow only media path/timestamps."""
    value = copy.deepcopy(scene)
    value["audio"] = "<reviewed-audio-path>"
    value["timing"]["duration"] = "<complete-media-duration>"
    for group in value["timing"]["groups"]:
        for word in group["words"]:
            word["start"] = "<source-aligned-start>"
            word["end"] = "<source-aligned-end>"
    return value


def verify() -> dict:
    manifest = current_json("docs/slate-block05-20261217/media-manifest.json")
    alignment = current_json("docs/slate-block05-20261217/alignment.json")
    clips = manifest["clips"]
    require(manifest["sampleRate"] == 48000 and manifest["channels"] == 2
            and manifest["rate"] == 1, "The original 48 kHz stereo rate must remain 1")
    require(tuple(clip["scene"] for clip in clips) == SCENES,
            "Manifest must contain exactly the 15 Block 05 scenes in slate order")
    require([clip["slate"] for clip in clips] == list(range(57, 72)),
            "Manifest slate numbering must be exactly 057–071")
    require(tuple(item["scene"] for item in alignment) == SCENES,
            "Alignment must contain exactly the 15 reviewed scenes in slate order")
    media_directory = ROOT / "frontend/public/story/suno-block05-20261217"
    actual_media = {path.relative_to(ROOT).as_posix() for path in media_directory.rglob("*")
                    if path.is_file()}
    require(actual_media == {clip["path"] for clip in clips},
            "The public Block 05 directory must contain exactly the 15 final reviewed outputs")
    clip_by_scene = {clip["scene"]: clip for clip in clips}
    alignment_by_scene = {item["scene"]: item for item in alignment}
    before = before_json(CAMPAIGN)
    current = current_json(CAMPAIGN)
    require(len(before) == 149 and "campaign" not in before,
            "Expected 149 continuation scenes; the opening remains separate")
    require(list(before) == list(current), "Campaign scene keys/order changed")
    changed = []
    words = groups = 0
    for scene, old in before.items():
        new = current[scene]
        if scene not in SCENES:
            require(new == old, f"Unrelated campaign scene changed: {scene}")
            continue
        require(new != old, f"Required Block 05 scene was not replaced: {scene}")
        require(without_audio_times(new) == without_audio_times(old),
                f"Canonical text, groups or other scene data changed: {scene}")
        clip = clip_by_scene[scene]
        extension = "wav" if scene == "valdrek-outro" else "mp3"
        expected_path = ("frontend/public/story/suno-block05-20261217/"
                         f"level-{old['level']}-{old['kind']}.{extension}")
        require(clip["path"] == expected_path and clip["rate"] == 1,
                f"Unexpected output path or playback rate: {scene}")
        require(clip["path"] == "frontend/public/story/" + new["audio"],
                f"Runtime media path differs from reviewed output: {scene}")
        require(new["timing"]["duration"] == clip["outputSamples"] / 48000,
                f"Runtime duration differs from the complete reviewed output: {scene}")
        timed_words = [word for group in new["timing"]["groups"] for word in group["words"]]
        aligned_words = alignment_by_scene[scene]["words"]
        require(len(timed_words) == len(aligned_words), f"Alignment token count differs: {scene}")
        for word, aligned in zip(timed_words, aligned_words):
            require(word["text"] == aligned["expected"], f"Alignment token differs: {scene}")
            for boundary in ("start", "end"):
                value = word[boundary]
                require(type(value) in (int, float) and math.isfinite(value),
                        f"Invalid word timestamp: {scene}")
                expected = round(aligned[boundary] * 48000) - clip["sourceStartSample"] + clip["leadPadSamples"]
                require(round(value * 48000) == expected,
                        f"Runtime word timestamp differs from source alignment: {scene}")
        groups += len(new["timing"]["groups"])
        words += sum(len(group["words"]) for group in new["timing"]["groups"])
        changed.append(scene)
    require(tuple(changed) == SCENES, "Unexpected changed-scene membership or order")
    require(words == 629 and groups == 70, "Expected the complete 629-word/70-group Block 05")

    # All runtime, Admin, translations, titles and opening source remain byte-identical.
    # Only the campaign's bounded data edits and the explicit import test may change.
    source_paths = git("ls-tree", "-r", "--name-only", BASE, "--", "frontend/src").decode().splitlines()
    current_source_paths = git("ls-files", "-co", "--exclude-standard", "--", "frontend/src").decode().splitlines()
    require(set(current_source_paths) == set(source_paths),
            "Runtime source file membership changed")
    protected_text = [path for path in source_paths
                      if path not in (CAMPAIGN, "frontend/src/pages/story/storySequence.test.mjs")]
    for path in protected_text:
        require((ROOT / path).read_bytes() == before_bytes(path),
                f"Protected runtime/translation/title file changed: {path}")

    old_inventory, new_inventory = before_json(INVENTORY), current_json(INVENTORY)
    old_contract, new_contract = before_json(CONTRACT), current_json(CONTRACT)
    require(len(old_inventory["audio"]) == len(new_inventory["audio"]) == 150,
            "Active narration inventory count changed")
    require(len(old_contract["entries"]) == len(new_contract["entries"]) == 360,
            "Original-media contract count changed")
    retained_audio = []
    for old, new in zip(old_inventory["audio"], new_inventory["audio"]):
        require(old["scene"] == new["scene"], "Inventory scene order changed")
        if old["scene"] in SCENES:
            clip = clip_by_scene[old["scene"]]
            value = (ROOT / clip["path"]).read_bytes()
            require(new["path"] == clip["path"] and new["gitBlob"] == blob_hash(value),
                    "Inventory output binding differs")
            mutable = ("path", "gitBlob", "replacementReview")
            require({key: value for key, value in old.items() if key not in mutable}
                    == {key: value for key, value in new.items() if key not in mutable},
                    f"Target inventory classification changed: {old['scene']}")
            continue
        require(old == new, f"Unrelated audio inventory entry changed: {old['scene']}")
        if old["scene"] == "campaign" or "/suno-block" in old["path"]:
            value = (ROOT / old["path"]).read_bytes()
            require(blob_hash(value) == old["gitBlob"],
                    f"Original opening or prior block bytes changed: {old['path']}")
            retained_audio.append(old["path"])
    for old, new in zip(old_contract["entries"], new_contract["entries"]):
        if old.get("kind") == "audio" and old.get("scene") in SCENES:
            require(new["scene"] == old["scene"] and new["kind"] == old["kind"],
                    "Contract scene order/kind changed")
            mutable = ("path", "sha256", "gitBlob", "reason")
            require({key: value for key, value in old.items() if key not in mutable}
                    == {key: value for key, value in new.items() if key not in mutable},
                    f"Target contract classification/review changed: {old['scene']}")
            clip = clip_by_scene[old["scene"]]
            value = (ROOT / clip["path"]).read_bytes()
            require(new["path"] == clip["path"] and new["sha256"] == clip["sha256"]
                    and new["sha256"] == hashlib.sha256(value).hexdigest()
                    and new["gitBlob"] == blob_hash(value),
                    f"Contract output binding differs: {old['scene']}")
        else:
            require(old == new, f"Unrelated original-media contract entry changed: {old['path']}")
    old_contract.pop("entries")
    new_contract.pop("entries")
    require(old_contract == new_contract, "Unrelated contract metadata changed")
    old_inventory.pop("audio")
    new_inventory.pop("audio")
    require("block05Replacement" not in old_inventory and "block05Replacement" in new_inventory,
            "Expected one new Block 05 review while preserving prior review history")
    summary = new_inventory["block05Replacement"]
    verification = current_json("docs/slate-block05-20261217/media-verification.json")
    require(verification["passed"] is True and summary["mediaVerificationPassed"] is True
            and summary["sourceSha256"] == manifest["source"]["sha256"] == verification["sourceSha256"],
            "Block 05 review must bind the passed exact-source media verification")
    require(summary["musicOnlyOverlaps"] == manifest["musicOnlyOverlaps"]
            and summary["musicOnlyOverlapCount"] == len(manifest["musicOnlyOverlaps"])
            and summary["musicOnlyOverlapSamples"] == sum(item["duplicatedMusicSamples"]
                                                         for item in manifest["musicOnlyOverlaps"]),
            "Review must retain the exact measured music-only overlap intervals")
    require(summary["minimumMeasuredSnrDb"] == min(item["snrDb"] for item in verification["clips"]
                                                   if item["snrDb"] is not None)
            and summary["minimumMeasuredSnrDb"] >= 35,
            "Review must retain the unchanged passed output quality gate")
    new_inventory.pop("block05Replacement")
    require(old_inventory == new_inventory, "Prior media-inventory history or metadata changed")
    require(len(retained_audio) == 57, "Expected opening and all 56 prior block recordings")
    return {
        "schemaVersion": 1, "baselineCommit": BASE, "changedScenes": changed,
        "canonicalWordCount": words, "canonicalGroupCount": groups,
        "canonicalTextAndGroupStructureUnchanged": True,
        "otherCampaignScenesUnchanged": len(before) - len(SCENES),
        "otherNarrationScenesUnchangedExcludingOpening": len(before) - len(SCENES),
        "campaignOpeningDataUnchanged": True,
        "runtimeSourceFileMembershipUnchanged": True,
        "allRuntimeWordTimestampsMatchSourceAlignment": True,
        "byteIdenticalRuntimeTranslationAndTitleFiles": protected_text,
        "byteIdenticalOpeningAndPriorBlockAudio": retained_audio,
        "priorOriginalMediaEntriesAndReviewHistoryUnchanged": True,
        "listeningClaim": False, "passed": True,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    try:
        report = verify()
    except (KeyError, OSError, ValueError, TypeError, subprocess.CalledProcessError) as error:
        report = {"schemaVersion": 1, "baselineCommit": BASE, "passed": False, "error": str(error)}
    encoded = json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(encoded, encoding="utf-8")
    sys.stdout.write(encoded)
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
