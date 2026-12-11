"""Synthetic singing phrases (own data): rendered sine+harmonics with real
vibrato (5.5 Hz, +/-30 cents, ramping in 0.15 s after onset) and legato
note transitions, in C/G/D major and A minor. Targets are known exactly,
so pitch accuracy IS measurable on these (unlike the Caruso clips)."""
import json, os
import numpy as np
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
SR = 16000

def midi_freq(m):
    return 440.0 * 2 ** ((m - 69) / 12)

def render_phrase(notes, vibrato_rate=5.5, vibrato_cents=30):
    """notes: list of (midi, seconds). Returns 16-bit mono samples."""
    total = sum(d for _, d in notes)
    n = int(total * SR)
    out = np.zeros(n)
    t = np.arange(n) / SR
    pos = 0
    for midi, dur in notes:
        m = int(dur * SR)
        tt = np.arange(m) / SR
        f0 = midi_freq(midi)
        # vibrato ramps in after 0.15 s, sine LFO
        ramp = np.clip((tt - 0.15) / 0.25, 0, 1)
        cents = vibrato_cents * ramp * np.sin(2 * np.pi * vibrato_rate * tt)
        phase = 2 * np.pi * np.cumsum(f0 * 2 ** (cents / 1200.0)) / SR
        # harmonic stack, decaying; gentle attack/release per note (legato)
        sig = (np.sin(phase) + 0.4 * np.sin(2 * phase)
               + 0.18 * np.sin(3 * phase) + 0.07 * np.sin(4 * phase))
        env = np.minimum(1.0, tt / 0.08) * np.minimum(1.0, (dur - tt) / 0.08)
        env = np.clip(env, 0, 1)
        out[pos:pos + m] += sig * env * 0.5
        pos += m
    out = np.clip(out, -0.95, 0.95)
    return (out * 32767).astype(np.int16)

PHRASES = []
def phrase(pid, key, kind, midis, durs):
    PHRASES.append({"id": pid, "key": key, "kind": kind,
                    "notes": [{"midi": m, "seconds": d} for m, d in zip(midis, durs)]})

# C major (60=C4)
phrase("syn-sing-c-scale-up", "C", "scale-up", [60, 62, 64, 65, 67, 69, 71, 72], [0.6] * 8)
phrase("syn-sing-c-scale-down", "C", "scale-down", [72, 71, 69, 67, 65, 64, 62, 60], [0.6] * 8)
phrase("syn-sing-c-arpeggio", "C", "arpeggio", [60, 64, 67, 72, 67, 64], [0.7, 0.7, 0.7, 0.9, 0.7, 0.9])
phrase("syn-sing-c-melody", "C", "melody", [67, 69, 71, 72, 71, 69, 67, 64], [0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 1.0])
phrase("syn-sing-c-hold", "C", "held-notes", [65, 67, 69], [1.4, 1.4, 1.6])
phrase("syn-sing-c-step", "C", "stepwise", [60, 62, 60, 64, 62, 65, 64, 67], [0.5] * 8)
# G major (67=G4 top area, use 55=G3 base)
phrase("syn-sing-g-scale-up", "G", "scale-up", [55, 57, 59, 60, 62, 64, 66, 67], [0.6] * 8)
phrase("syn-sing-g-scale-down", "G", "scale-down", [67, 66, 64, 62, 60, 59, 57, 55], [0.6] * 8)
phrase("syn-sing-g-arpeggio", "G", "arpeggio", [55, 59, 62, 67, 62, 59], [0.7, 0.7, 0.7, 0.9, 0.7, 0.9])
phrase("syn-sing-g-melody", "G", "melody", [62, 64, 66, 67, 66, 64, 62, 59], [0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 1.0])
phrase("syn-sing-g-hold", "G", "held-notes", [60, 62, 64], [1.4, 1.4, 1.6])
phrase("syn-sing-g-step", "G", "stepwise", [55, 57, 55, 59, 57, 60, 59, 62], [0.5] * 8)
# D major
phrase("syn-sing-d-scale-up", "D", "scale-up", [62, 64, 66, 67, 69, 71, 73, 74], [0.6] * 8)
phrase("syn-sing-d-scale-down", "D", "scale-down", [74, 73, 71, 69, 67, 66, 64, 62], [0.6] * 8)
phrase("syn-sing-d-arpeggio", "D", "arpeggio", [62, 66, 69, 74, 69, 66], [0.7, 0.7, 0.7, 0.9, 0.7, 0.9])
phrase("syn-sing-d-melody", "D", "melody", [69, 71, 73, 74, 73, 71, 69, 66], [0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 1.0])
phrase("syn-sing-d-hold", "D", "held-notes", [67, 69, 71], [1.4, 1.4, 1.6])
phrase("syn-sing-d-step", "D", "stepwise", [62, 64, 62, 66, 64, 67, 66, 69], [0.5] * 8)
# A minor
phrase("syn-sing-am-scale-up", "Am", "scale-up", [57, 59, 60, 62, 64, 65, 67, 69], [0.6] * 8)
phrase("syn-sing-am-scale-down", "Am", "scale-down", [69, 67, 65, 64, 62, 60, 59, 57], [0.6] * 8)
phrase("syn-sing-am-arpeggio", "Am", "arpeggio", [57, 60, 64, 69, 64, 60], [0.7, 0.7, 0.7, 0.9, 0.7, 0.9])
phrase("syn-sing-am-melody", "Am", "melody", [64, 65, 67, 69, 67, 65, 64, 60], [0.5, 0.5, 0.5, 0.8, 0.5, 0.5, 0.5, 1.0])
phrase("syn-sing-am-hold", "Am", "held-notes", [62, 64, 65], [1.4, 1.4, 1.6])
phrase("syn-sing-am-step", "Am", "stepwise", [57, 59, 57, 60, 59, 62, 60, 64], [0.5] * 8)

for p in PHRASES:
    samples = render_phrase([(n["midi"], n["seconds"]) for n in p["notes"]])
    wavfile.write(os.path.join(HERE, p["id"] + ".wav"), SR, samples)
    p["duration_s"] = round(sum(n["seconds"] for n in p["notes"]), 2)
    p["vibrato_rate_hz"] = 5.5
    p["vibrato_depth_cents"] = 30

json.dump(PHRASES, open(os.path.join(HERE, "synthetic-phrases.json"), "w"), indent=2)
print(f"rendered {len(PHRASES)} synthetic singing phrases, "
      f"{sum(p['duration_s'] for p in PHRASES):.1f}s total")
