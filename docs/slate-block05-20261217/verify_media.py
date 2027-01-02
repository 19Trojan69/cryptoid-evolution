#!/usr/bin/env python3
"""Verify the Block 05 sample-preserving cuts against the original recording.

Requires Python 3, NumPy and ffmpeg. No speech recognition or listening claim is
made by this verifier. The manifest's speech boundaries must come from separately
reviewed transcription/alignment evidence. All source and output paths in the
manifest are repository-relative. Example:

  python docs/slate-block05-20261217/verify_media.py \\
    --source "/path/to/Block 05 - Level 20-24 - Slates 057-071.mp3" \\
    --report /tmp/media-check.json

The only permitted transform is one contiguous original PCM interval, squared
fades at its outer edges, followed by optional zero padding. Adjacent intervals
may overlap only in the aligned music gap, at least 50 ms after the previous
scene's last speech and 50 ms before the next scene's first speech. All source
samples are retained at least once; aligned speech is retained exactly once.
Every duplicated music sample is reported. MP3 is lossy, so the pre-encode PCM
hash is exact; final decoded audio is checked by sample count and signal-to-noise
ratio rather than described as lossless.

The last Slate071 clip has one tightly pinned exception: preserve its complete original ending without an added final fade, because independent model-only text reaches278.66s of the278.68s source. The uncertain interval is not adopted as canonical speech; its actual source PCM remains unattenuated and receives1.8s after that endpoint. All other fades remain mandatory.

Every runtime word must match the canonical token and source-sample conversion
in alignment.json. These machine word boundaries estimate speech positions;
adjacent estimates do not measure sample-exact silence or justify adding pauses.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np


EXPECTED_SCENES = (
    "level-20", "vorathen", "vorathen-outro",
    "level-21", "drazkell", "drazkell-outro",
    "level-22", "nethrava", "nethrava-outro",
    "level-23", "valdrek", "valdrek-outro",
    "level-24", "korzeth", "korzeth-outro",
)
SAMPLE_RATE = 48_000
CHANNELS = 2
MIN_SNR_DB = 35.0
MIN_SPEECH_GUARD_SECONDS = 0.35
MIN_OVERLAP_SPEECH_GUARD_SECONDS = 0.05


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def sha256_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def pcm_bytes(value: np.ndarray) -> bytes:
    return np.ascontiguousarray(value, dtype="<f4").tobytes()


def decode(file: Path) -> np.ndarray:
    command = [
        "ffmpeg", "-nostdin", "-v", "error", "-i", str(file),
        "-map", "0:a:0", "-f", "f32le", "-acodec", "pcm_f32le",
        "-ar", str(SAMPLE_RATE), "-ac", str(CHANNELS), "pipe:1",
    ]
    decoded = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    require(decoded.returncode == 0,
            f"ffmpeg decode failed for {file}: "
            + decoded.stderr.decode("utf-8", errors="replace")[-1000:])
    require(len(decoded.stdout) % (4 * CHANNELS) == 0,
            f"Incomplete PCM frame in {file}")
    samples = np.frombuffer(decoded.stdout, dtype="<f4").reshape(-1, CHANNELS)
    require(len(samples) > 0 and bool(np.isfinite(samples).all()),
            f"Empty or non-finite PCM in {file}")
    return samples


def integer(item: dict, name: str, scene: str) -> int:
    value = item.get(name)
    require(type(value) is int and value >= 0,
            f"{scene}: {name} must be a non-negative integer sample count")
    return value


def verify_source_coverage(items: list[dict], source_samples: int) -> dict:
    """Reject omissions, reordering and speech duplication; measure music overlap."""
    require(type(source_samples) is int and source_samples > 0,
            "Expected a positive original decoded source sample count")
    guard = math.ceil(MIN_OVERLAP_SPEECH_GUARD_SECONDS * SAMPLE_RATE)
    previous = None
    retained_samples = 0
    overlaps = []
    for item in items:
        scene = item["scene"]
        start = integer(item, "sourceStartSample", scene)
        end = integer(item, "sourceEndSample", scene)
        first = integer(item, "firstSpeechSample", scene)
        last = integer(item, "lastSpeechSample", scene)
        require(0 <= start < end <= source_samples,
                f"{scene}: invalid original source interval")
        require(start <= first < last <= end,
                f"{scene}: aligned speech outside original source interval")
        if previous is None:
            require(start == 0, "The original recording's complete beginning must be retained")
        else:
            require(start > previous["start"] and end > previous["end"],
                    f"{scene}: source intervals were reversed, repeated or reordered")
            require(start <= previous["end"],
                    f"{scene}: original source samples were omitted between clips")
            require(first > previous["last"],
                    f"{scene}: aligned speech intervals overlap or are out of order")
            if start < previous["end"]:
                require(start >= previous["last"] + guard,
                        f"{scene}: overlap reaches the previous aligned speech guard")
                require(previous["end"] <= first - guard,
                        f"{scene}: overlap reaches the current aligned speech guard")
                count = previous["end"] - start
                overlaps.append({
                    "previousScene": previous["scene"],
                    "currentScene": scene,
                    "sourceStartSample": start,
                    "sourceEndSample": previous["end"],
                    "duplicatedMusicSamples": count,
                    "duplicatedMusicSeconds": count / SAMPLE_RATE,
                    "afterPreviousSpeechSeconds": (start - previous["last"]) / SAMPLE_RATE,
                    "beforeCurrentSpeechSeconds": (first - previous["end"]) / SAMPLE_RATE,
                    "classification": "aligned-non-speech-music-only",
                })
        retained_samples += end - start
        previous = {"scene": scene, "start": start, "end": end, "last": last}
    require(previous is not None and previous["end"] == source_samples,
            "The original recording's complete ending must be retained")
    duplicated_samples = sum(overlap["duplicatedMusicSamples"] for overlap in overlaps)
    require(retained_samples == source_samples + duplicated_samples,
            "Original source coverage differs from its measured music-only overlaps")
    return {
        "allOriginalSourceSamplesRetainedAtLeastOnce": True,
        "allAlignedSpeechIntervalsRetainedExactlyOnce": True,
        "originalSourceSamples": source_samples,
        "retainedSourceSamplesIncludingMusicOverlap": retained_samples,
        "duplicatedMusicSamples": duplicated_samples,
        "minimumOverlapSpeechGuardSeconds": MIN_OVERLAP_SPEECH_GUARD_SECONDS,
        "musicOnlyOverlaps": overlaps,
    }


def verify_text_and_cues(repository: Path, source_path: Path, items: list[dict]) -> dict:
    scenes = json.loads((repository / "frontend/src/pages/story/robotCampaign.json")
                        .read_text(encoding="utf-8"))
    alignment_path = Path(__file__).with_name("alignment.json")
    alignment_bytes = alignment_path.read_bytes()
    alignment = json.loads(alignment_bytes)
    require(isinstance(alignment, list)
            and tuple(item.get("scene") for item in alignment) == EXPECTED_SCENES,
            "Expected source alignment for all 15 distinct scenes in original slate order")
    aligned_scenes = {item["scene"]: item for item in alignment}
    probe = subprocess.run([
        "ffprobe", "-v", "error", "-show_format", "-of", "json", str(source_path),
    ], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    require(probe.returncode == 0, "Could not read original recording text metadata")
    tags = json.loads(probe.stdout)["format"].get("tags", {})
    lyrics = tags.get("lyrics-eng")
    require(isinstance(lyrics, str) and bool(lyrics.strip()),
            "Original recording must retain its embedded lyrics-eng text evidence")
    ordered_words = []
    cue_count = 0
    for item in items:
        scene = item["scene"]
        timing = scenes[scene]["timing"]
        words = [word for group in timing["groups"] for word in group["words"]]
        require(len(words) > 0, f"{scene}: missing timed source words")
        aligned_words = aligned_scenes[scene].get("words")
        require(isinstance(aligned_words, list) and len(aligned_words) == len(words),
                f"{scene}: runtime word count differs from source alignment")
        duration = timing["duration"]
        require(type(duration) in (int, float) and math.isfinite(duration),
                f"{scene}: invalid scene duration")
        require(abs(duration - item["outputSamples"] / SAMPLE_RATE) <= 0.001,
                f"{scene}: authored duration differs from complete exported audio")
        previous_end = 0.0
        for index, (word, aligned) in enumerate(zip(words, aligned_words)):
            start, end = word.get("start"), word.get("end")
            require(isinstance(word.get("text"), str) and bool(word["text"].strip()),
                    f"{scene}: empty or missing timed source word")
            require(type(start) in (int, float) and type(end) in (int, float)
                    and math.isfinite(start) and math.isfinite(end)
                    and 0 <= start < end <= duration,
                    f"{scene}: word outside complete audio bounds")
            require(start >= previous_end - 0.001,
                    f"{scene}: reversed or overlapping word timing")
            require(word["text"] == aligned.get("expected"),
                    f"{scene}: word {index} differs from the canonical source alignment token")
            source_start, source_end = aligned.get("start"), aligned.get("end")
            require(type(source_start) in (int, float) and type(source_end) in (int, float)
                    and math.isfinite(source_start) and math.isfinite(source_end)
                    and 0 <= source_start < source_end,
                    f"{scene}: invalid source alignment for word {index}")
            first_sample = round(source_start * SAMPLE_RATE)
            last_sample = round(source_end * SAMPLE_RATE)
            require(item["sourceStartSample"] <= first_sample < last_sample <= item["sourceEndSample"],
                    f"{scene}: aligned source word {index} is outside the retained source interval")
            relative_start = round((first_sample - item["sourceStartSample"]
                                    + item["leadPadSamples"]) / SAMPLE_RATE, 6)
            relative_end = round((last_sample - item["sourceStartSample"]
                                  + item["leadPadSamples"]) / SAMPLE_RATE, 6)
            require(start == relative_start and end == relative_end,
                    f"{scene}: runtime word {index} does not match the source-sample alignment")
            previous_end = end
            ordered_words.append(word["text"])
        require(item["firstSpeechSample"] == round(aligned_words[0]["start"] * SAMPLE_RATE)
                and item["lastSpeechSample"] == round(aligned_words[-1]["end"] * SAMPLE_RATE),
                f"{scene}: manifest speech endpoints differ from source alignment")
        relative_first = (item["firstSpeechSample"] - item["sourceStartSample"]
                          + item["leadPadSamples"]) / SAMPLE_RATE
        relative_last = (item["lastSpeechSample"] - item["sourceStartSample"]
                         + item["leadPadSamples"]) / SAMPLE_RATE
        require(abs(words[0]["start"] - relative_first) <= 0.001,
                f"{scene}: first timed word disagrees with source speech alignment")
        require(abs(words[-1]["end"] - relative_last) <= 0.001,
                f"{scene}: last timed word disagrees with source speech alignment")
        cue_count += len(timing["groups"])
    metadata_text = " ".join(lyrics.split())
    runtime_text = " ".join(ordered_words)
    require(runtime_text == metadata_text,
            "The full ordered text of the 15 runtime scenes differs from original lyrics metadata")
    require(len(ordered_words) == 629, "Expected the reviewed full 629-word block")
    return {
        "orderedRuntimeWords": len(ordered_words),
        "orderedSentenceGroups": cue_count,
        "originalLyricsMetadataMatches": True,
        "allWordsWithinCompleteAudio": True,
        "speechEndpointsMatchSourceSampleAlignment": True,
        "allWordTextAndSampleTimesMatchSourceAlignment": True,
        "alignmentSha256": sha256_bytes(alignment_bytes),
        "machineWordBoundariesAreNotSampleExactSilenceMeasurements": True,
        "textMetadataIsNotSpokenAudioProof": True,
    }


def reconstruct(source: np.ndarray, item: dict) -> tuple[np.ndarray, dict]:
    scene = item["scene"]
    start = integer(item, "sourceStartSample", scene)
    end = integer(item, "sourceEndSample", scene)
    lead = integer(item, "leadPadSamples", scene)
    tail = integer(item, "tailPadSamples", scene)
    fade_in = integer(item, "fadeInSamples", scene)
    fade_out = integer(item, "fadeOutSamples", scene)
    first = integer(item, "firstSpeechSample", scene)
    last = integer(item, "lastSpeechSample", scene)
    output_count = integer(item, "outputSamples", scene)
    require(0 <= start < end <= len(source), f"{scene}: invalid source interval")
    require(start <= first < last <= end, f"{scene}: speech outside source interval")
    interval_count = end - start
    final_tail_exception = item.get("endingTreatment") == "preserve-original-natural-ending-without-added-fade"
    if final_tail_exception:
        # Only this source's last clip may keep its original natural ending.
        # A low-confidence independent model-only phrase reaches 278.66 s, so
        # an added fade would cover a potential voiced interval. Keep it intact.
        require(scene == "korzeth-outro" and item.get("slate") == 71
                and end == len(source) == 13_376_640
                and fade_out == 0 and tail == 85_440,
                "Only the exact reviewed final natural-ending exception is permitted")
        require(item.get("uncertainTailReviewIntervalSamples") == [13_308_480, 13_375_680],
                "The final model-only review interval must remain exactly recorded")
        require(item.get("sourceTailPcmSha256") == sha256_bytes(pcm_bytes(source[last:end])),
                "Original final tail PCM identity must be pinned")
        require(fade_in >= 14_400, f"{scene}: opening fade must retain at least 300 ms")
    else:
        require(fade_in >= 14_400 and fade_out >= 14_400,
                f"{scene}: ordinary outer music fades need at least 300 ms")
    require(fade_in + fade_out <= interval_count,
            f"{scene}: outer fades must not overlap")
    require(output_count == lead + interval_count + tail,
            f"{scene}: sample count implies a missing interval or time-scale change")
    guard = math.ceil(MIN_SPEECH_GUARD_SECONDS * SAMPLE_RATE)
    in_guard = first - start - fade_in
    out_guard = end - fade_out - last
    require(in_guard >= guard,
            f"{scene}: opening fade is less than 0.35 s before speech")
    require(out_guard >= guard,
            f"{scene}: ending fade is less than 0.35 s after speech")
    lead_to_speech = lead + first - start
    after_speech = end - last + tail
    require(lead_to_speech >= math.ceil(0.5 * SAMPLE_RATE),
            f"{scene}: speech has less than 0.5 s lead-in")
    require(after_speech >= math.ceil(1.6 * SAMPLE_RATE),
            f"{scene}: speech has less than 1.6 s ending tail")

    # The source interval is retained in full and at the original sample rate.
    # Fades affect only music outside the separately aligned speech boundaries.
    cut = source[start:end].copy()
    opening = np.linspace(0.0, 1.0, fade_in, dtype=np.float64) ** 2
    ending = np.linspace(0.0, 1.0, fade_out, dtype=np.float64)[::-1] ** 2
    cut[:fade_in] *= opening[:, None]
    if fade_out:
        cut[-fade_out:] *= ending[:, None]
    if final_tail_exception:
        require(np.array_equal(cut[last-start:], source[last:end]),
                "No added fade or gain change may touch the complete original final tail")
        require(end + tail - 13_375_680 >= 86_400,
                "Even the uncertain model-only endpoint needs at least 1.8 s before output ends")
    expected = np.concatenate((
        np.zeros((lead, CHANNELS), dtype=np.float32), cut,
        np.zeros((tail, CHANNELS), dtype=np.float32),
    ))
    require(len(expected) == output_count, f"{scene}: reconstructed sample mismatch")
    require(sha256_bytes(pcm_bytes(expected)) == item["expectedPcmSha256"],
            f"{scene}: exact pre-encode PCM hash differs from the reviewed transform")
    return expected, {
        "sourceStartSample": start,
        "sourceEndSample": end,
        "retainedSourceSamples": interval_count,
        "outputSamples": output_count,
        "timeScale": 1,
        "leadToSpeechSeconds": lead_to_speech / SAMPLE_RATE,
        "tailAfterSpeechSeconds": after_speech / SAMPLE_RATE,
        "openingSpeechGuardSeconds": in_guard / SAMPLE_RATE,
        "endingSpeechGuardSeconds": None if final_tail_exception else out_guard / SAMPLE_RATE,
        "endingTreatment": item.get("endingTreatment", "guarded-squared-fade"),
        "originalFinalTailUnattenuated": final_tail_exception,
        "uncertainReviewTailAfterSeconds": (end + tail - 13_375_680) / SAMPLE_RATE if final_tail_exception else None,
        "expectedPcmSha256": item["expectedPcmSha256"],
    }


def verify(args: argparse.Namespace) -> dict:
    repository = Path(__file__).resolve().parents[2]
    manifest_path = args.manifest.resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    require(manifest.get("sampleRate") == SAMPLE_RATE, "Expected original 48000 Hz")
    require(manifest.get("channels") == CHANNELS, "Expected original stereo channels")
    require(manifest.get("rate", 1) == 1, "Manifest must retain normal playback speed")
    items = manifest.get("clips")
    require(isinstance(items, list), "clips must be an ordered list")
    require(tuple(item.get("scene") for item in items) == EXPECTED_SCENES,
            "Expected all 15 distinct scenes in the original slate order")
    require(len({item.get("path") for item in items}) == len(items),
            "Every scene needs a distinct output file")
    source_path = args.source.resolve() if args.source else repository / manifest["source"]["path"]
    require(source_path.is_file(),
            "The original upload is retained outside this repository. "
            "Pass --source with the original Block 05 MP3 path.")
    require(sha256_bytes(source_path.read_bytes()) == manifest["source"]["sha256"],
            "Original uploaded source SHA-256 mismatch")
    require(manifest["source"]["sha256"] == "620a3318ae6ea67f529fbb9737fd6aa45c735bf7ad6c57fb4cad22d4d1ffc966",
            "Expected the exact authorized original Block 05 source")
    source = decode(source_path)
    require(len(source) == manifest["source"]["decodedSamples"],
            "Original decoded source sample count mismatch")
    coverage = verify_source_coverage(items, len(source))
    require(manifest.get("musicOnlyOverlaps") == coverage["musicOnlyOverlaps"],
            "Declared overlaps must equal independently measured source coverage")
    text_result = verify_text_and_cues(repository, source_path, items)
    results = []
    for item in items:
        scene = item["scene"]
        require(item.get("rate", 1) == 1, f"{scene}: clip rate must remain 1")
        output_path = repository / item["path"]
        require(sha256_bytes(output_path.read_bytes()) == item["sha256"],
                f"{scene}: output file SHA-256 mismatch")
        expected, result = reconstruct(source, item)
        actual = decode(output_path)
        require(actual.shape == expected.shape,
                f"{scene}: decoded MP3 count differs: {actual.shape} vs {expected.shape}")
        expected64 = expected.astype(np.float64)
        actual64 = actual.astype(np.float64)
        signal = float(np.sum(expected64 ** 2))
        noise = float(np.sum((actual64 - expected64) ** 2))
        require(signal > 0, f"{scene}: expected audio is silent")
        snr = math.inf if noise == 0 else 10 * math.log10(signal / noise)
        require(snr >= MIN_SNR_DB,
                f"{scene}: decoded MP3 SNR {snr:.3f} dB is below {MIN_SNR_DB} dB")
        correlation = float(np.corrcoef(expected64.ravel(), actual64.ravel())[0, 1])
        require(math.isfinite(correlation), f"{scene}: invalid decoded correlation")
        result.update({
            "scene": scene,
            "path": item["path"],
            "sha256": item["sha256"],
            "decodedSamples": len(actual),
            "snrDb": None if math.isinf(snr) else round(snr, 6),
            "sampleCorrelation": round(correlation, 9),
            "decodedPeak": float(np.max(np.abs(actual))),
            "passed": True,
        })
        results.append(result)
    return {
        "schemaVersion": 1,
        "verification": "contiguous-source-intervals-squared-outer-fades-zero-padding-music-only-overlap",
        "sourceSha256": manifest["source"]["sha256"],
        "sampleRate": SAMPLE_RATE,
        "channels": CHANNELS,
        "minimumSnrDb": MIN_SNR_DB,
        "minimumSpeechGuardSeconds": MIN_SPEECH_GUARD_SECONDS,
        "preEncodePcmEquality": True,
        **coverage,
        "losslessMp3Claim": False,
        "listeningClaim": False,
        "textAndCueVerification": text_result,
        "clips": results,
        "passed": True,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path,
                        default=Path(__file__).with_name("media-manifest.json"))
    parser.add_argument("--source", type=Path, help="Optional original MP3 path override")
    parser.add_argument("--report", type=Path, help="Write a JSON verification report")
    args = parser.parse_args()
    try:
        report = verify(args)
    except (KeyError, OSError, ValueError, TypeError) as error:
        report = {"schemaVersion": 1, "passed": False, "error": str(error)}
    encoded = json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(encoded, encoding="utf-8")
    sys.stdout.write(encoded)
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
