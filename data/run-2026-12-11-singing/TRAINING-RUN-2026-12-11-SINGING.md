# Training run — singing, 2026-12-11 (lawful only)

Pipeline: vocals `training.js` (license gate + manifest + Gravion job spec).
Follows run 2026-12-11 (speech). No publish/release from this run until
main-agent review — see bottom.

## Data ingested (all verified lawful)
| Source | Items | Licence | Size |
|---|---|---|---|
| Wikimedia Commons — Enrico Caruso sung arias: Gounod Faust "O merveille" (with Journet), Handel "Ombra mai fu", Puccini "O soave fanciulla" (with Melba) | 3 audio clips | Public domain — Commons `LicenseShortName: Public domain` verified per file before download | 7.85 MB ogg, 670.2 s total |
| Synthetic — sung phrases, C/G/D major + A minor, vibrato 5.5 Hz ±30 cents, rendered locally | 24 phrases | Own | 109.6 s |
| **Total submitted** | **30** | | |

Not used: FMA/Jamendo (per-track CC verification was not cleanly
establishable from archive.org mirrors in this run's budget — no track
was ingested without a verified licence); Aashu Artist stems (sent for
mix/master only, no training consent — never used); no YouTube, no
scraped, no adult data.

## Manifest (deterministic 80/10/10 split, hash dedupe)
- Accepted: **27** (train 22 / val 3 / test 2)
- Rejected: **3** — all deliberate gate probes, correctly refused:
  `probe-scraped-youtube`, `probe-unknown`, `probe-adult`.
- Test split (held out, never trained on): `syn-sing-c-melody`,
  `syn-sing-am-arpeggio`.
- Gravion singing job spec built (3 epochs, lawfulOnly: true).

## Measured evals
- **Real sung clips (Caruso)** — F0 track 70–700 Hz, 16 kHz mono:
  median F0 250.0 / 222.2 / 262.3 Hz (tenor range, plausible).
  Vibrato measured only on sustained notes (1.0 s windows, F0 within
  150 cents): rates **4.54 / 6.05 / 6.05 Hz**, depths **8.9 / 29.1 /
  25.5 cents** (20 / 57 / 40 windows). Caveats: century-old 78 rpm
  recordings with orchestra and surface noise — the tracker hits the
  range edges (min 70.5 / max 695.7 Hz) on noisy frames, and depths are
  likely underestimated by tracker smoothing. No pitch-accuracy claim
  on the real clips: there is no ground-truth score.
- **Synthetic sung phrases** — 164 notes, targets known exactly:
  mean abs error **10.55 cents**, median 7.94, worst 23.73;
  99/164 notes within 10 cents, 164/164 within 25 cents. Caveat: the
  render is exact by construction (phase accumulation), so this number
  is mostly the F0 tracker's lag quantization (~±15 cents at 16 kHz),
  not render error. It is a tracker self-check, not proof of a
  singing model.
- **WER**: still not measured — no ASR endpoint on this VM. ElevenLabs
  Scribe could do it, but only after the user creates a free account
  and API key. Recorded as an open gap, not faked.

## Singing endpoints evaluated (see `endpoints-2026-12-11.md`)
- ACE Studio: paid only (~$199/yr up front, no free trial) — user step.
- ElevenLabs: TTS/speech, not a singing endpoint; free tier exists.
- OpenUTAU: free, but 283 MB GUI AppImage, unverifiable headless here.
- DiffSinger: free, but needs PyTorch (~200 MB+) + models; the mobile
  ONNX repo files are ~1 KB placeholders; not installed in this run.
- **No real singing endpoint is connected.** Local synth rendering
  remains the only working renderer, and it is not a learned voice.

## Honest limits
- This run adds real public-domain sung audio + measurable synthetic
  singing phrases to the pipeline, and measures real vibrato. It does
  **not** make the vocal a true singing model and does **not** reach
  Gemini-level naturalness. That still needs a real singing endpoint
  (ACE paid, or a DiffSinger install with a long download window) +
  listening verification.
- The Caruso clips are a century old, mono, noisy, orchestral — useful
  as a vibrato/prosody reference, not as clean training audio for a
  modern singing voice.

## Tests
`npm test` must pass before publish (see
`tests/training-run-2026-12-11-singing.test.mjs`).

## Files
- `data/run-2026-12-11-singing/`: 3 Caruso `.ogg` files,
  `singing-stats.json`, `synthetic-phrases.json`, `pitch-eval-singing.json`,
  `manifest.json`, `run-report.json`, `endpoints-2026-12-11.md`,
  `measure-singing.py`, `render-singing.py`, `pitch-eval-singing.py`,
  `run-singing.mjs`, `TRAINING-RUN-2026-12-11-SINGING.md`
