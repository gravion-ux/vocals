# Real singing endpoint — free routes, connected 2026-12-11

Supersedes the 2026-12-11 morning verdict in `endpoints-2026-12-11.md`
("no real singing endpoint is connected"). As of this run, **a real
singing endpoint IS connected, free, on this VM**: OpenUTAU-Chiaki CLI
(CHiAKi DiffSinger voicebank). A second route, DiffSinger PyTorch, is
installed and rendering; its first test run was killed at 81/100
diffusion steps by a runtime restart and is being re-run.

No payment, no laptop, lawful data only. No copyrighted / scraped /
adult data anywhere. CHiAKi is a free community voice — she is NOT the
user's voice, and this is NOT a clone of the user. Songs made with her
may be used commercially per her terms (`terms.txt` in the voicebank).

## Route 2 — OpenUTAU-Chiaki CLI (CONNECTED, verified)

- Package: `chiakich/OpenUtau-chiaki` v1.2.1 (2026-12-09),
  `OpenUtau-Chiaki-cli-linux-x64.tar.gz`, 543.9 MB, CPU only.
  Download + unpack only — no torch, no .NET build, no GUI.
- Voice: CHiAKi v1.8.1, DiffSinger, 28 languages incl. English
  (`DiffSingerEnglishPhonemizer`), range C3–G5. Vocoder:
  `chiaki_vocoder 2026.12.1`, NSF-HiFiGAN, Apache 2.0.
- Commands (from the unpacked dir):
  `OpenUtau.Cli phonemizers --singer ./Singers/Chiaki`
  `OpenUtau.Cli ustx score.json --out song.ustx`
  `OpenUtau.Cli phonemize song.ustx --singer ./Singers/Chiaki`
  `OpenUtau.Cli render song.ustx --singer ./Singers/Chiaki
  --load-pitch untuned --steps 20 --steps-variance 40
  --steps-pitch 10 --seed 1 --out song.wav`
- Credit the vocal as "Vocal: CHiAKi (DiffSinger)".

### Verified render (this run)

- Input: `chiaki-twinkle-score.json` — "Twin-kle twin-kle
  lit-tle star", C4 C4 G4 G4 A4 A4 G4, 100 BPM, English phonemizer.
- Output: `chiaki-twinkle-2026-12-11.wav` — 44.1 kHz mono, 7.30 s,
  peak 0.434, RMS 0.1059. Render exit 0, no errors/warnings.
- F0 check (autocorrelation, 0.3 s windows): silence until ~1.9 s
  (project starts at tick 1920), then ~249–264 Hz on the C4 notes
  (C4 = 261.6 Hz) and ~380–445 Hz on the G4/A4 notes
  (G4 = 392 Hz, A4 = 440 Hz). Pitch follows the score.
- Render time: ~90 s on this VM's CPU for 7.3 s of audio.

## Route 1 — DiffSinger PyTorch (installed, render in progress)

- Code: `openvpi/DiffSinger` v1.7.0. Torch 2.4.1 CPU (195 MB)
  + numpy/scipy/librosa in `diffsinger/venv`.
- Model: `0218_opencpop_ds1000_velocity` (703 MB, 360k steps,
  velocity control) + NSF-HiFiGAN 44.1k vocoder (50 MB).
- Voice: Opencpop — female, **Chinese only**. English/Hindi
  lyrics will NOT sing correctly with this model.
- Fixes needed to run on Python 3.12 / modern libs (all in the
  working copy under `diffsinger/code-v17`, not upstream):
  `scipy.signal.kaiser` -> `scipy.signal.windows.kaiser`;
  deps installed: matplotlib, h5py, praat-parselmouth, resampy,
  six, regex, packaging, pycwt, scikit-image, jieba, g2p-en,
  webrtcvad, textgrid, pyloudnorm, inflect, setuptools 80.9.0
  (pkg_resources), g2pM, pytorch-lightning 1.9.5.
- Gotchas found: `ds_cascade` word mode omits velocity/gender
  keys (use phoneme mode); the 0218 model trained with
  `use_midi: false`, so its frontend is ParameterEncoder and it
  needs manual `ph_dur` + manual `f0_seq` (Hz curve) — automatic
  pitch leaves f0 None and crashes.
- First test run (Twinkle Twinkle, Chinese, 30 phonemes, manual
  F0 curve): model + vocoder loaded, diffusion sampling reached
  81/100 steps (~11 min, ~9 s/step on CPU), then the run was
  killed by a runtime restart before the WAV was written.
  Re-run started detached; total render ~15 min for 8.75 s audio.
- Status at publish time: NOT yet verified — see the rerun log
  `diffsinger/test-infer-2026-12-11-rerun.log`. Do not claim it
  works until a WAV exists.

## Route 3 — DiffSinger ONNX voicebanks (not attempted)

- onnxruntime + a DiffSinger ONNX voicebank (TIGER v102 540 MB,
  CANARY v106 520 MB, TRITON v106 518 MB, LIEE MM 2.8 283 MB).
  Lightest local route after Chiaki CLI. Fallback if Routes 1–2
  fail. Most English banks are non-commercial; vocoders CC BY-NC-SA.

## What this does NOT do (honest limits)

- This is NOT a true singing model of the user's voice and NOT
  Gemini-level naturalness. CHiAKi is a community female voice;
  the Opencpop model is a Chinese female voice. A real clone of
  the user's singing voice still needs his own consented
  recordings + a training run, which this VM cannot do.
- No ASR/WER measurement yet — no ASR endpoint on this VM.
  ElevenLabs free-tier Scribe could measure WER, but only after
  the user creates a free account + API key (user step, not done
  here, no account created on his behalf):
  1. Create a free account at elevenlabs.io.
  2. Make an API key (free tier, 10,000 credits/month).
  3. Share the key through the secure flow only — never in chat.

## Reproduce

- Chiaki: download the v1.2.1 CLI tarball, unpack, run the four
  commands above with `chiaki-twinkle-score.json`.
- DiffSinger: see `diffsinger/test_infer.py` (phoneme mode,
  manual F0 curve) and `diffsinger/README` notes in the run log.
  Full dep list: see the fixes list above.
