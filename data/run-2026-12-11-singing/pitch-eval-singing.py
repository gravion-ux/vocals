"""Pitch-accuracy eval for synthetic singing phrases: per-note median F0
(autocorrelation tracker, 70-700 Hz) vs the known target MIDI, in cents.
Skips the first 0.15 s of each note (onset/vibrato ramp) and the last 0.05 s."""
import json, os
import numpy as np
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
SR = 16000

def f0_median(x, sr, lo=70, hi=700, frame=1024):
    f0s = []
    for i in range(0, len(x) - frame, 512):
        seg = x[i:i + frame].astype(float)
        seg = seg - seg.mean()
        if np.sqrt((seg ** 2).mean()) < 0.005:
            continue
        ac = np.correlate(seg, seg, mode="full")[frame - 1:]
        ac[:int(sr / hi)] = 0
        lag = int(np.argmax(ac[int(sr / hi):int(sr / lo)])) + int(sr / hi)
        f0 = sr / lag
        if lo <= f0 <= hi:
            f0s.append(f0)
    return float(np.median(f0s)) if f0s else None

def cents(measured, midi):
    target = 440.0 * 2 ** ((midi - 69) / 12)
    return 1200 * np.log2(measured / target)

phrases = json.load(open(os.path.join(HERE, "synthetic-phrases.json")))
all_err, per_phrase = [], {}
for p in phrases:
    sr, x = wavfile.read(os.path.join(HERE, p["id"] + ".wav"))
    x = x.astype(float) / 32768.0
    errs, pos = [], 0.0
    for n in p["notes"]:
        start = int((pos + 0.15) * sr)
        end = int((pos + n["seconds"] - 0.05) * sr)
        f0 = f0_median(x[start:end], sr)
        if f0 is None:
            errs.append(None)
        else:
            e = cents(f0, n["midi"])
            errs.append(round(e, 1))
            all_err.append(abs(e))
        pos += n["seconds"]
    errs = [e for e in errs if e is not None]
    per_phrase[p["id"]] = {
        "key": p["key"], "kind": p["kind"],
        "notes": len(errs),
        "mean_abs_cents": round(float(np.mean([abs(e) for e in errs])), 2),
        "worst_abs_cents": round(float(np.max([abs(e) for e in errs])), 2),
        "errors_cents": errs,
    }
    print(p["id"], per_phrase[p["id"]]["mean_abs_cents"],
          "worst", per_phrase[p["id"]]["worst_abs_cents"])

summary = {
    "phrases": len(per_phrase),
    "notes_total": sum(v["notes"] for v in per_phrase.values()),
    "mean_abs_cents": round(float(np.mean(all_err)), 2),
    "median_abs_cents": round(float(np.median(all_err)), 2),
    "worst_abs_cents": round(float(np.max(all_err)), 2),
    "notes_within_10_cents": int(sum(1 for e in all_err if e <= 10)),
    "notes_within_25_cents": int(sum(1 for e in all_err if e <= 25)),
    "per_phrase": per_phrase,
}
json.dump(summary, open(os.path.join(HERE, "pitch-eval-singing.json"), "w"), indent=2)
print("SUMMARY:", {k: v for k, v in summary.items() if k != "per_phrase"})
