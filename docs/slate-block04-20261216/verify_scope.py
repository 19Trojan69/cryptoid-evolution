#!/usr/bin/env python3
"""Verify the bounded Block 04 integration against the published Testnet base.

Read-only. No recognition, listening, physical-device or deployment claim.
Run from any directory; use --report to save the result.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
BASE = "3961700d98f0f28c6dd12f59509ceac9166ca675"
SCENES = (
    "level-15", "irdavoss", "irdavoss-outro",
    "level-16", "rhazvorn", "rhazvorn-outro",
    "level-17", "kelvash", "kelvash-outro",
    "level-18", "othravel", "othravel-outro",
    "level-19", "zarnvek", "zarnvek-outro",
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
    manifest = current_json("docs/slate-block04-20261216/media-manifest.json")
    clips = manifest["clips"]
    require(tuple(clip["scene"] for clip in clips) == SCENES,
            "Manifest must contain exactly the 15 Block 04 scenes in slate order")
    require([clip["slate"] for clip in clips] == list(range(42, 57)),
            "Manifest slate numbering must be exactly 042–056")
    clip_by_scene = {clip["scene"]: clip for clip in clips}
    before = before_json(CAMPAIGN)
    current = current_json(CAMPAIGN)
    require(list(before) == list(current), "Campaign scene keys/order changed")
    changed = []
    words = groups = 0
    for scene, old in before.items():
        new = current[scene]
        if scene not in SCENES:
            require(new == old, f"Unrelated campaign scene changed: {scene}")
            continue
        require(new != old, f"Required Block 04 scene was not replaced: {scene}")
        require(without_audio_times(new) == without_audio_times(old),
                f"Canonical text, groups or other scene data changed: {scene}")
        clip = clip_by_scene[scene]
        require(clip["path"] == "frontend/public/story/" + new["audio"],
                f"Runtime media path differs from reviewed output: {scene}")
        groups += len(new["timing"]["groups"])
        words += sum(len(group["words"]) for group in new["timing"]["groups"])
        changed.append(scene)
    require(tuple(changed) == SCENES, "Unexpected changed-scene membership or order")
    require(words == 630 and groups == 69, "Expected the complete 630-word/69-group Block 04")

    # Translation source files, titles and original opening timing stay byte-identical.
    protected_text = [
        "frontend/src/pages/story/storyTiming.json",
        "frontend/src/pages/story/storyScenes.ts",
        "frontend/src/pages/story/StoryBriefing.tsx",
        "frontend/src/pages/AdminStoryScenes.tsx",
    ]
    for directory in ("frontend/src/pages/story/subtitles", "frontend/src/locales/storyTitles"):
        protected_text += git("ls-tree", "-r", "--name-only", BASE, "--", directory).decode().splitlines()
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
            require(new["path"] == clip["path"], "Inventory output path differs")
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
    require("block04Replacement" not in old_inventory and "block04Replacement" in new_inventory,
            "Expected one new Block 04 review while preserving prior review history")
    new_inventory.pop("block04Replacement")
    require(old_inventory == new_inventory, "Prior media-inventory history or metadata changed")
    require(len(retained_audio) == 42, "Expected opening and all 41 prior block recordings")
    return {
        "schemaVersion": 1, "baselineCommit": BASE, "changedScenes": changed,
        "canonicalWordCount": words, "canonicalGroupCount": groups,
        "canonicalTextAndGroupStructureUnchanged": True,
        "otherCampaignScenesUnchanged": len(before) - len(SCENES),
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
