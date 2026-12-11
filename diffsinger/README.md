# DiffSinger workbench (free singing endpoint)

Local-only workbench, NOT shipped in full: the venv, model
checkpoints, downloads and the OpenUTAU-Chiaki unpack (gigabytes)
live here on disk but are git-ignored. Only this README and
`test_infer.py` are tracked.

## What is here (on disk, untracked)

- `venv/` — Python 3.12 venv, torch 2.4.1 CPU + numpy/scipy/librosa
  + the compat deps listed in the run report.
- `code-v17/` — openvpi/DiffSinger v1.7.0 (one compat patch:
  `scipy.signal.kaiser` -> `scipy.signal.windows.kaiser`).
- `code/` — openvpi/DiffSinger v1.2.0 (reference only, too old
  for Python 3.12).
- `checkpoints/` — `0218_opencpop_ds1000_velocity` acoustic model
  (703 MB, Chinese only) + NSF-HiFiGAN 44.1k vocoder (50 MB).
- `downloads/` — original zips/wheels (torch, models, Chiaki CLI).
- `openutau-chiaki/` — OpenUtau-Chiaki CLI v1.2.1 + CHiAKi
  voicebank (the connected endpoint; see the run report).
- `chiaki-test/` — Twinkle score + .ustx + render log + WAV.
- `test_infer.py` — DiffSinger PyTorch test driver (phoneme mode,
  manual F0 curve; see the run report for why).
- `test-infer-2026-12-11*.log` — run logs.

## Reproduce

- Chiaki (works): see
  `../data/run-2026-12-11-singing/SINGING-ENDPOINT-2026-12-11.md`.
- DiffSinger PyTorch: `cd code-v17 && PYTHONPATH=. ../venv/bin/python
  ../test_infer.py` (~15 min CPU for 8.75 s audio).
