import numpy as np, json
from scipy.io import wavfile
sr = 16000
scale = [60,62,64,65,67,69,71,72,71,69,67,65,64,62,60]
def freq(midi): return 440*2**((midi-69)/12)
# render: 0.5s per note, sine + 2nd/3rd harmonic, 20ms fades
sig = np.zeros(int(sr*0.5*len(scale)))
for i, m in enumerate(scale):
    f = freq(m); t = np.arange(int(sr*0.5))/sr
    seg = 0.6*np.sin(2*np.pi*f*t) + 0.25*np.sin(2*np.pi*2*f*t) + 0.12*np.sin(2*np.pi*3*f*t)
    fade = np.minimum(1, np.minimum(np.arange(len(t))/(0.02*sr), (len(t)-np.arange(len(t)))/(0.02*sr)))
    sig[i*int(sr*0.5):(i+1)*int(sr*0.5)] = seg*fade
wavfile.write("data/run-2026-12-11/rendered-scale.wav", sr, (sig*32767).astype(np.int16))
# measure dominant freq in middle 0.3s of each note
res=[]
for i, m in enumerate(scale):
    seg = sig[i*int(sr*0.5)+int(0.1*sr): i*int(sr*0.5)+int(0.4*sr)]
    spec = np.abs(np.fft.rfft(seg*np.hanning(len(seg))))
    faxis = np.fft.rfftfreq(len(seg), 1/sr)
    f_meas = faxis[np.argmax(spec)]
    f_exp = freq(m)
    cents = 1200*np.log2(f_meas/f_exp)
    res.append({"midi": m, "expected_hz": round(f_exp,2), "measured_hz": round(float(f_meas),2), "cents_error": round(float(cents),2)})
    print(res[-1])
errs = np.array([abs(r["cents_error"]) for r in res])
print(f"mean_abs_cents={errs.mean():.2f} max_abs_cents={errs.max():.2f} within_10_cents={int((errs<=10).sum())}/{len(errs)}")
json.dump({"notes": res, "mean_abs_cents": round(float(errs.mean()),2), "max_abs_cents": round(float(errs.max()),2), "within_10_cents": f"{int((errs<=10).sum())}/{len(errs)}"},
          open("data/run-2026-12-11/pitch-eval.json","w"), indent=2)
