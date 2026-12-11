# Training run — 2026-12-11 (lawful only)

Pipeline: vocals v1.10.0 `training.js` (license gate + manifest + Gravion job spec).
No publish/release from this run — for main-agent review first.

## Data ingested (all verified lawful)
| Source | Items | Licence | Size |
|---|---|---|---|
| LibriVox — R. W. Gilder "Sonnet", 3 readers (alp, bk, ccs) | 3 audio clips | Public domain (CC PD mark 1.0, verified on archive.org metadata) | 1.83 MB, 227.8 s total |
| Project Gutenberg — Shakespeare, Sonnet 18 (14 lines) | 14 text items | Public domain | 14 lines |
| Synthetic — C-major phrase, MIDI 60–72, generated locally | 15 items | Own | — |
| **Total submitted** | **35** | | |

## Manifest (deterministic 80/10/10 split, hash dedupe)
- Accepted: **32** (train 26 / val 4 / test 2)
- Rejected: **3** — all deliberate gate probes, correctly refused:
  `probe-scraped-youtube` (copyrighted-scraped), `probe-unknown` (unknown licence),
  `probe-adult` (adult source). No scraped YouTube, no copyrighted, no adult data entered.
- Test split (held out, never trained on): Sonnet 18 lines 4 and 8.
- Gravion job specs built for speaking, singing, writing (3 epochs each, lawfulOnly: true).

## Measured evals
- **Pitch accuracy** (rendered C-major scale via `synth.js` note frequencies, FFT-measured):
  mean abs error **3.53 cents**, worst note **10.79 cents**, 13/15 notes within 10 cents.
  Caveat: most of the error is FFT bin resolution (3.33 Hz bins), not synth error.
- **Real-speech prosody** (autocorrelation F0 track, 70–400 Hz, 16 kHz mono):
  median F0 121.2 / 158.4 / 163.3 Hz across the three readers; pooled median 158.4 Hz.
  Saved as `data/prosody-profile-2026-12-11.json` — calibration reference for the
  humanvoice prosody layer, not a trained voice model.
- **WER**: hook verified (`wordErrorRate` identical = 0, one word dropped = 0.125 on
  Sonnet 18 line 1), but **no real WER measured** — there is no ASR endpoint on this
  VM (no Whisper; installing one would need ~200–400 MB at slow network). Recorded
  as an open gap, not faked.

## Honest limits
- This run proves the pipeline end-to-end on real lawful data and measures pitch +
  prosody. It does **not** make the vocal a true singing model and does **not**
  reach Gemini-level naturalness. That still needs (a) much more lawful singing
  data ingested, and (b) a real singing endpoint + listening verification.
- Speech-rate estimate from energy onsets was discarded as unreliable (frame noise).

## Tests
`npm test`: **86/86 pass** (was 83; +3 new tests for this run's manifest, prosody
profile and pitch eval). No code in `training.js` / `humanvoice.js` / `synth.js` changed.

## Files
- `data/run-2026-12-11/manifest.json`, `run-report.json`, `pitch-eval.json`,
  `speech-stats.json`, `sonnet18-lines.json`, 3 LibriVox MP3s
- `data/prosody-profile-2026-12-11.json`
- `tests/training-run-2026-12-11.test.mjs`
