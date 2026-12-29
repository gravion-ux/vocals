#!/usr/bin/env python3
"""Reference-based mastering for Vocals exports (optional external tool).

Vocals itself masters in the browser (Mix & Master, Streaming -14 dB
preset). This script is an optional second step for a finished WAV:
give it your mix and a reference track whose loudness / tone / stereo
width you like, and it writes a mastered WAV matched to that reference.

The matching is done by Matchering (https://github.com/sergree/matchering),
an independent open-source project by Sergey Grishakov, licensed under
GPL-3.0. It is NOT part of Vocals and none of its code is included here:
this script only calls it as an external, separately installed tool.
Vocals keeps working exactly as before if it is not installed.

Install (once, in a virtualenv so nothing else is touched):

    python3 -m venv .venv-master
    .venv-master/bin/pip install matchering

Use:

    .venv-master/bin/python tools/reference-master.py \
        --target my-mix.wav --reference reference-track.wav \
        --output my-mix-mastered.wav

Only master audio you own or have the rights to. The reference track is
analysed for loudness/tone/width only; no part of it is copied into the
output.
"""

import argparse
import math
import subprocess
import sys
import wave
from pathlib import Path

INSTALL_HINT = (
    "Matchering is not installed in this Python environment.\n"
    "Install it once (separate virtualenv, Vocals itself needs nothing):\n"
    "  python3 -m venv .venv-master\n"
    "  .venv-master/bin/pip install matchering\n"
    "Then re-run this script with .venv-master/bin/python."
)


def wav_stats(path):
    """RMS/peak in dBFS for a 16-bit PCM WAV, stdlib only."""
    with wave.open(str(path), "rb") as w:
        frames, width, channels = w.getnframes(), w.getsampwidth(), w.getnchannels()
        raw = w.readframes(frames)
    if width != 2 or frames == 0:
        return None
    import array

    samples = array.array("h")
    samples.frombytes(raw)
    peak = max(abs(s) for s in samples) / 32768.0
    rms = math.sqrt(sum((s / 32768.0) ** 2 for s in samples) / len(samples))
    db = lambda x: round(20 * math.log10(x), 2) if x > 0 else float("-inf")
    return {"channels": channels, "seconds": round(frames / w.getframerate(), 2),
            "rms_db": db(rms), "peak_db": db(peak)}


def integrated_lufs(path):
    """Integrated loudness via ffmpeg ebur128, if ffmpeg is present."""
    try:
        out = subprocess.run(
            ["ffmpeg", "-nostats", "-i", str(path), "-filter_complex",
             "ebur128", "-f", "null", "-"],
            capture_output=True, text=True, timeout=300,
        ).stderr
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return None
    value = None
    for line in out.splitlines():
        if "I:" in line and "LUFS" in line:
            try:
                value = float(line.split("I:")[1].split("LUFS")[0])
            except (IndexError, ValueError):
                pass
    return value


def report(label, path):
    stats = wav_stats(path)
    lufs = integrated_lufs(path)
    parts = [f"{label}: {path}"]
    if stats:
        parts.append(f"{stats['seconds']}s, {stats['channels']}ch, "
                     f"RMS {stats['rms_db']} dBFS, peak {stats['peak_db']} dBFS")
    if lufs is not None:
        parts.append(f"integrated {lufs} LUFS")
    print(" | ".join(parts))


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Master a Vocals WAV against a reference track "
                    "(optional external Matchering tool, GPL-3.0).")
    parser.add_argument("--target", required=True, help="your mix WAV")
    parser.add_argument("--reference", required=True,
                        help="reference track WAV to match loudness/tone/width")
    parser.add_argument("--output", required=True, help="mastered WAV to write")
    args = parser.parse_args(argv)

    target, reference, output = (Path(args.target), Path(args.reference),
                                 Path(args.output))
    for path, label in ((target, "target"), (reference, "reference")):
        if not path.is_file():
            print(f"error: {label} file not found: {path}", file=sys.stderr)
            return 2
    if output.resolve() in (target.resolve(), reference.resolve()):
        print("error: output must differ from target/reference", file=sys.stderr)
        return 2

    try:
        import matchering as mg
    except ImportError:
        print(INSTALL_HINT, file=sys.stderr)
        return 3

    report("target   ", target)
    report("reference", reference)
    mg.process(target=str(target), reference=str(reference),
               results=[mg.pcm16(str(output))])
    if not output.is_file() or output.stat().st_size == 0:
        print("error: mastering produced no output", file=sys.stderr)
        return 1
    report("mastered ", output)
    print("done. Compare against the browser Streaming (-14 dB) export "
          "and keep whichever sits better; streaming services normalise "
          "to about -14 LUFS either way.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
