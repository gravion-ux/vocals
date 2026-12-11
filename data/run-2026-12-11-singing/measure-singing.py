"""Singing run 2026-12-11: F0 + vibrato analysis of real public-domain sung clips.
Reuses the autocorrelation tracker from the 2026-12-11 speech run, extended to
70-700 Hz for tenor range. No ground-truth score exists for the Caruso clips,
so pitch accuracy is NOT claimed on them — only measured F0 contour stats and
vibrato rate/depth. Honest numbers only."""
import subprocess, json, os
import numpy as np
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))

def to_wav(src, wav):
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", src,
                    "-ar", "16000", "-ac", "1", wav], check=True)

def f0_track(x, sr, frame=1024, hop=512, lo=70, hi=700):
    f0s, times = [], []
    for i in range(0, len(x) - frame, hop):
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
            times.append(i / sr)
    return np.array(f0s), np.array(times)

def vibrato(f0s, times):
    """Vibrato rate (Hz) + depth (cents) measured ONLY on sustained notes:
    1.0 s windows where F0 stays within 150 cents. Melodic jumps are
    excluded, so the residual is vibrato, not the melody. Returns
    (rate, depth, n_windows)."""
    if len(f0s) < 40:
        return None, None, 0
    cents = 1200 * np.log2(f0s / np.median(f0s))
    dt = float(np.median(np.diff(times)))
    win = int(1.0 / dt)
    rates, depths = [], []
    for s in range(0, len(cents) - win, win // 2):
        seg = cents[s:s + win]
        if seg.max() - seg.min() > 150:
            continue  # melodic movement, not a held note
        x = seg - np.linspace(seg[0], seg[-1], len(seg))  # linear detrend
        spec = np.abs(np.fft.rfft(x * np.hanning(len(x))))
        freqs = np.fft.rfftfreq(len(x), dt)
        band = (freqs >= 3.5) & (freqs <= 8.0)
        if not band.any():
            continue
        rates.append(float(freqs[band][int(np.argmax(spec[band]))]))
        depths.append(float(np.std(x)))
    if not rates:
        return None, None, 0
    return round(float(np.median(rates)), 2), round(float(np.median(depths)), 1), len(rates)

CLIPS = [
    ("caruso-faust-omerveille", "Gounod Faust 'O merveille', Caruso & Journet"),
    ("caruso-handel-ombramaifu", "Handel 'Ombra mai fu', Caruso"),
    ("caruso-melba-osoavefanciulla", "Puccini 'O soave fanciulla', Caruso & Melba"),
]

out = {}
for name, desc in CLIPS:
    to_wav(os.path.join(HERE, name + ".ogg"), os.path.join(HERE, name + ".wav"))
    sr, x = wavfile.read(os.path.join(HERE, name + ".wav"))
    x = x.astype(float) / 32768.0
    dur = len(x) / sr
    rms = float(np.sqrt((x ** 2).mean()))
    f0, t = f0_track(x, sr)
    voiced_frac = round(len(f0) / max(1, int((len(x) - 1024) / 512)), 3)
    rate, depth, nwin = vibrato(f0, t)
    out[name] = {
        "description": desc,
        "license": "public-domain (Wikimedia Commons, verified LicenseShortName)",
        "duration_s": round(dur, 2), "rms": round(rms, 4),
        "f0_median_hz": round(float(np.median(f0)), 1) if len(f0) else None,
        "f0_mean_hz": round(float(f0.mean()), 1) if len(f0) else None,
        "f0_min_hz": round(float(f0.min()), 1) if len(f0) else None,
        "f0_max_hz": round(float(f0.max()), 1) if len(f0) else None,
        "f0_frames": int(len(f0)), "voiced_frame_fraction": voiced_frac,
        "vibrato_rate_hz": rate, "vibrato_depth_cents": depth,
        "vibrato_windows": nwin,
    }
    print(name, out[name])

json.dump(out, open(os.path.join(HERE, "singing-stats.json"), "w"), indent=2)
print("wrote singing-stats.json")
