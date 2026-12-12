#!/usr/bin/env python3
"""Compare a rendered mono float32 capture with a decoded narration recording.

This is an acoustic alignment check, not a media.currentTime check.  Window
matching estimates local rate as well as offset.  Initial capture silence is
reported separately; a short capture never establishes complete narration.
Requires ffmpeg, numpy and scipy.  Run --self-test with a real --reference to
exercise deliberate prefix removal, rate change, interior removal and tail loss.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
from typing import Any

import numpy as np
from scipy import signal


ANALYSIS_RATE = 1000
WINDOW_SECONDS = 0.8
STRIDE_SECONDS = 0.5
MIN_CORRELATION = 0.72
PREFIX_TOLERANCE = 0.12
RATE_TOLERANCE = 0.015
CONTINUITY_TOLERANCE = 0.10


def decode_reference(path: Path, rate: int) -> np.ndarray:
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(path), "-vn", "-f", "f32le",
        "-ar", str(rate), "-ac", "1", "-",
    ])
    return np.frombuffer(raw, dtype="<f4").astype(np.float64)


def reduce_rate(samples: np.ndarray, rate: int) -> np.ndarray:
    divisor = math.gcd(rate, ANALYSIS_RATE)
    return signal.resample_poly(samples, ANALYSIS_RATE // divisor,
                                rate // divisor).astype(np.float64)


def first_activity(samples: np.ndarray, rate: int) -> tuple[int, float]:
    """Find the first sustained low-level output, not an individual noise sample."""
    if not samples.size:
        return 0, 0.0
    width = max(1, round(rate * 0.005))
    energy = signal.convolve(samples * samples, np.ones(width) / width,
                             mode="same", method="fft")
    rms = np.sqrt(np.maximum(energy, 0))
    peak = float(np.max(rms))
    # -60 dB relative to the observed RMS maximum; absolute floor rejects
    # floating point worklet residue but retains the recording's musical lead.
    threshold = max(1e-7, peak * 0.001)
    positions = np.flatnonzero(rms >= threshold)
    if not positions.size or peak < 1e-7:
        return len(samples), threshold
    return int(positions[0]), threshold


def best_match(reference: np.ndarray, window: np.ndarray) -> dict[str, float]:
    """Find reference position and rate jointly using normalized FFT matching."""
    best = {"correlation": -1.0, "referenceStart": 0.0, "localRate": 1.0}

    def try_rate(rate: float) -> None:
        stretched = signal.resample(window, max(3, round(len(window) * rate)))
        stretched -= stretched.mean()
        length = len(stretched)
        denominator_window = float(np.dot(stretched, stretched))
        if denominator_window <= 1e-18 or length > len(reference):
            return
        numerator = signal.correlate(reference, stretched, mode="valid", method="fft")
        prefix = np.r_[0.0, np.cumsum(reference)]
        prefix_square = np.r_[0.0, np.cumsum(reference * reference)]
        sums = prefix[length:] - prefix[:-length]
        sums_square = prefix_square[length:] - prefix_square[:-length]
        variance = np.maximum(sums_square - sums * sums / length, 0)
        denominator = np.sqrt(variance * denominator_window)
        correlation = np.divide(numerator, denominator, out=np.full_like(numerator, -1.0),
                                where=denominator > 1e-12)
        offset = int(np.argmax(correlation))
        score = float(correlation[offset])
        if score > best["correlation"]:
            best.update(correlation=min(1.0, score),
                        referenceStart=offset / ANALYSIS_RATE,
                        localRate=float(rate))

    # Normal and the deliberate 1.10 control are exact grid points.  Search a
    # sufficiently broad range to detect common playback rate changes rather
    # than only testing the desired value.
    for rate in np.arange(0.80, 1.25001, 0.005):
        try_rate(round(float(rate), 6))
    coarse = best["localRate"]
    for rate in np.arange(max(0.75, coarse - 0.005), min(1.30, coarse + 0.005) + 0.00001, 0.0005):
        try_rate(round(float(rate), 6))
    return best


def compare(reference: np.ndarray, capture: np.ndarray, sample_rate: int,
            full_capture: bool = False) -> dict[str, Any]:
    if sample_rate < 8000 or sample_rate > 192000:
        raise ValueError("sample rate must be between 8000 and 192000 Hz")
    if not np.isfinite(reference).all() or not np.isfinite(capture).all():
        raise ValueError("PCM contains NaN or infinity")
    if reference.ndim != 1 or capture.ndim != 1:
        raise ValueError("reference and capture must be mono")
    capture_onset, capture_threshold = first_activity(capture, sample_rate)
    reference_onset, reference_threshold = first_activity(reference, sample_rate)
    leading_capture = capture_onset / sample_rate
    leading_reference = reference_onset / sample_rate
    ref = reduce_rate(reference, sample_rate)
    cap = reduce_rate(capture, sample_rate)
    window_length = round(WINDOW_SECONDS * ANALYSIS_RATE)
    first = round((leading_capture + 0.28) * ANALYSIS_RATE)
    stride = round(STRIDE_SECONDS * ANALYSIS_RATE)
    windows = []
    for start in range(first, len(cap) - window_length + 1, stride):
        current = cap[start:start + window_length]
        if np.sqrt(np.mean(current * current)) < max(1e-7, capture_threshold * 0.3):
            continue
        match = best_match(ref, current)
        match["captureStart"] = start / ANALYSIS_RATE
        match["captureCenter"] = (start + window_length / 2) / ANALYSIS_RATE
        match["referenceCenter"] = match["referenceStart"] + WINDOW_SECONDS * match["localRate"] / 2
        windows.append(match)
    reliable = [item for item in windows if item["correlation"] >= MIN_CORRELATION]
    result: dict[str, Any] = {
        "method": "normalized acoustic windows with independently searched local playback rate",
        "sampleRate": sample_rate,
        "analysisSampleRate": ANALYSIS_RATE,
        "referenceSamples": len(reference),
        "captureSamples": len(capture),
        "referenceDurationSeconds": len(reference) / sample_rate,
        "captureDurationSeconds": len(capture) / sample_rate,
        "captureLeadingActivitySeconds": leading_capture,
        "referenceLeadingActivitySeconds": leading_reference,
        "activityDetectionThresholds": {"capture": capture_threshold, "reference": reference_threshold},
        "fullCaptureRequested": full_capture,
        "fullNarrationVerified": False,
        "windowSeconds": WINDOW_SECONDS,
        "windowStrideSeconds": STRIDE_SECONDS,
        "windows": windows,
        "reliableWindowCount": len(reliable),
        "totalWindowCount": len(windows),
        "thresholds": {"minimumCorrelation": MIN_CORRELATION,
                       "prefixSeconds": PREFIX_TOLERANCE,
                       "rateDifferenceFromOne": RATE_TOLERANCE,
                       "continuitySeconds": CONTINUITY_TOLERANCE},
        "failures": [],
        "limits": [
            "Activity onset includes source silence and the output fade; it is not a wall-clock latency measurement.",
            "Pure source silence is acoustically indistinguishable from inserted silence.",
            "Speech content, loudspeaker hardware and uncaptured audio are not established by PCM correlation.",
        ],
    }
    if len(reliable) < 4:
        result["failures"].append("insufficient reliable acoustic windows")
        result["passed"] = False
        return result
    capture_centers = np.array([item["captureCenter"] for item in reliable])
    reference_centers = np.array([item["referenceCenter"] for item in reliable])
    local_rate = float(np.median([item["localRate"] for item in reliable]))
    offsets = reference_centers - local_rate * capture_centers
    intercept = float(np.median(offsets))
    # Estimate the prefix from early observations.  A later interior cut must
    # not be re-labelled as a missing opening merely because later windows
    # happen to outnumber the earlier ones.
    initial_intercept = float(np.median(offsets[:min(3, len(offsets))]))
    fitted_rate, fitted_intercept = np.polyfit(capture_centers, reference_centers, 1)
    continuity_span = float(np.max(offsets) - np.min(offsets))
    source_at_activity = float(initial_intercept + local_rate * leading_capture)
    missing_prefix_estimate = max(0.0, source_at_activity - leading_reference)
    mapped_capture_end = float(intercept + local_rate * len(capture) / sample_rate)
    uncorrelated = len(windows) - len(reliable)
    result.update({
        "medianLocalRate": local_rate,
        "fittedTimelineRate": float(fitted_rate),
        "fittedTimelineInterceptSeconds": float(fitted_intercept),
        "medianTimelineInterceptSeconds": intercept,
        "initialTimelineInterceptSeconds": initial_intercept,
        "sourceTimeAtFirstCaptureActivitySeconds": source_at_activity,
        "estimatedMissingAudiblePrefixSeconds": missing_prefix_estimate,
        "offsetContinuitySpanSeconds": continuity_span,
        "mappedCaptureEndSourceSeconds": mapped_capture_end,
        "medianCorrelation": float(np.median([item["correlation"] for item in reliable])),
        "minimumReliableCorrelation": float(min(item["correlation"] for item in reliable)),
    })
    if missing_prefix_estimate > PREFIX_TOLERANCE:
        result["failures"].append("audible source prefix is missing")
    if abs(local_rate - 1.0) > RATE_TOLERANCE:
        result["failures"].append("rendered playback rate differs from normal speed")
    if continuity_span > CONTINUITY_TOLERANCE:
        result["failures"].append("interior discontinuity or inconsistent source progression")
    if uncorrelated > max(1, len(windows) * 0.15):
        result["failures"].append("too many acoustic windows could not be aligned")
    if full_capture:
        if mapped_capture_end < len(reference) / sample_rate - 0.08:
            result["failures"].append("capture does not include the complete recording tail")
        if not result["failures"]:
            result["fullNarrationVerified"] = True
    else:
        result["limits"].append("Partial capture: completion of the full narration and its tail is unverified.")
    result["passed"] = not result["failures"]
    return result


def self_test(reference: np.ndarray, rate: int) -> dict[str, Any]:
    def render(source: np.ndarray, speed: float = 1.0, short: bool = True) -> np.ndarray:
        positions = np.arange(math.floor((len(source) - 1) / speed)) * speed
        output = np.interp(positions, np.arange(len(source)), source) * 0.6
        fade_length = min(len(output), round(0.24 * rate))
        output[:fade_length] *= np.linspace(0, 1, fade_length)
        output = np.r_[np.zeros(round(0.32 * rate)), output]
        return output[:round(5 * rate)] if short else output

    normal = render(reference)
    prefix = render(reference[round(0.4 * rate):])
    accelerated = render(reference, 1.10)
    interior_source = np.r_[reference[:round(2.4 * rate)], reference[round(2.8 * rate):]]
    interior = render(interior_source)
    complete = render(reference, short=False)
    missing_tail = complete[:-round(0.4 * rate)]
    cases = {
        "normal_with_320ms_startup_zeros_gain_and_240ms_fade": (normal, False, True),
        "removed_first_400ms": (prefix, False, False),
        "accelerated_1_10": (accelerated, False, False),
        "removed_interior_400ms": (interior, False, False),
        "full_capture_complete": (complete, True, True),
        "full_capture_missing_last_400ms": (missing_tail, True, False),
    }
    reports = {}
    for name, (capture, full, expected) in cases.items():
        report = compare(reference, capture, rate, full_capture=full)
        reports[name] = {"expectedPass": expected, "actualPass": report["passed"],
                         "failures": report["failures"],
                         "medianLocalRate": report.get("medianLocalRate"),
                         "estimatedMissingAudiblePrefixSeconds": report.get("estimatedMissingAudiblePrefixSeconds"),
                         "offsetContinuitySpanSeconds": report.get("offsetContinuitySpanSeconds"),
                         "fullNarrationVerified": report["fullNarrationVerified"]}
    passed = all(item["expectedPass"] == item["actualPass"] for item in reports.values())
    return {"passed": passed, "kind": "deliberately derived controls from the supplied actual reference; not browser output",
            "cases": reports}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--capture", type=Path, help="little-endian float32 mono PCM without a header")
    parser.add_argument("--sample-rate", type=int, default=16000)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--full-capture", action="store_true", help="require the complete reference tail, including padding")
    parser.add_argument("--self-test", action="store_true", help="run actual-reference derived positive/negative controls")
    args = parser.parse_args()
    reference = decode_reference(args.reference, args.sample_rate)
    if args.self_test:
        report = self_test(reference, args.sample_rate)
    else:
        if args.capture is None:
            parser.error("--capture is required unless --self-test is selected")
        raw = args.capture.read_bytes()
        if len(raw) % 4:
            raise ValueError("capture size is not a whole number of float32 mono samples")
        capture = np.frombuffer(raw, dtype="<f4").astype(np.float64)
        report = compare(reference, capture, args.sample_rate, full_capture=args.full_capture)
        report["captureSha256"] = hashlib.sha256(raw).hexdigest()
    report["reference"] = str(args.reference)
    report["referenceSha256"] = hashlib.sha256(args.reference.read_bytes()).hexdigest()
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    print(json.dumps({key: value for key, value in report.items() if key != "windows"}, indent=2))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f"PCM comparison failed: {error}", file=sys.stderr)
        sys.exit(2)
