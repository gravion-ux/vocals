import subprocess, numpy as np, json, os
from scipy.io import wavfile

def to_wav(mp3, wav):
    subprocess.run(["ffmpeg","-y","-v","error","-i",mp3,"-ar","16000","-ac","1",wav], check=True)

def f0_track(x, sr, frame=1024, hop=512):
    # autocorrelation pitch track, 70-400 Hz
    f0s=[]
    for i in range(0, len(x)-frame, hop):
        seg = x[i:i+frame].astype(float)
        seg = seg - seg.mean()
        if np.sqrt((seg**2).mean()) < 0.01: continue
        ac = np.correlate(seg, seg, mode="full")[frame-1:]
        ac[:int(sr/400)] = 0
        lag = int(np.argmax(ac[int(sr/400):int(sr/70)])) + int(sr/400)
        f0 = sr/lag
        if 70 <= f0 <= 400: f0s.append(f0)
    return np.array(f0s)

out={}
for name in ["sonnet_gilder_alp_64kb","sonnet_gilder_bk_64kb","sonnet_gilder_ccs_64kb"]:
    to_wav(name+".mp3", name+".wav")
    sr, x = wavfile.read(name+".wav")
    x = x.astype(float)/32768.0
    dur = len(x)/sr
    rms = float(np.sqrt((x**2).mean()))
    f0 = f0_track(x, sr)
    # speech rate: energy onset count approx (syllable-ish)
    env = np.abs(x)
    thr = 0.15*env.max()
    above = env > thr
    onsets = int(np.sum(above[1:] & ~above[:-1]))
    out[name] = {
        "duration_s": round(dur,2), "rms": round(rms,4),
        "f0_mean_hz": round(float(f0.mean()),1) if len(f0) else None,
        "f0_median_hz": round(float(np.median(f0)),1) if len(f0) else None,
        "f0_min_hz": round(float(f0.min()),1) if len(f0) else None,
        "f0_max_hz": round(float(f0.max()),1) if len(f0) else None,
        "f0_frames": len(f0), "energy_onsets": onsets,
        "onsets_per_min": round(onsets/(dur/60),1),
    }
    print(name, out[name])
json.dump(out, open("speech-stats.json","w"), indent=2)
