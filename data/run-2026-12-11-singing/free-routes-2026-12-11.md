# Free routes map for vocals / singing — 2026-12-11

Checked from this VM (4 vCPU, ~8 GB RAM, no GPU, network ~430 KB/s
measured on PyPI/GitHub, Python 3.12 only). No payment, no laptop,
lawful data only. Paid ACE Studio (~$199/yr) is NOT an option.

## What "free" can and cannot make

- CAN make, free: a real AI sung vocal from typed lyrics + melody
  (DiffSinger / OpenUTAU voicebanks), spoken-sung guide vocals from
  the repo's own synth, TTS narration (Fish Audio free tier, Kokoro).
- CANNOT make, free: a clone of the user's own singing voice, a
  Gemini-level natural singer, or a commercial-grade vocal with no
  tuning. Every free singing voice is a community voicebank with its
  own terms — read the terms before publishing anything made with it.

## Route 1 — DiffSinger, PyTorch (in progress, best control)

- What: openvpi/DiffSinger v1.7.0 code + `0218_opencpop_ds1000_velocity`
  acoustic model (703 MB) + NSF-HiFiGAN 44.1k vocoder (50 MB).
- Install: torch 2.4.1 CPU (195 MB) + numpy/scipy/librosa in a venv.
- Cost: ~1 GB downloads, ~30–40 min at measured speed.
- GPU: not needed (CPU inference, slow but works).
- Voice: Opencpop — female, **Chinese only**. English/Hindi lyrics
  will NOT sing correctly with this model (wrong phonemes).
- Status 2026-12-11: torch 2.4.1 installed, model + vocoder
  downloaded, deps installing, inference test pending.
- Verdict: proves a real singing endpoint in the repo, but the voice
  is Chinese-only — a proof, not the daily singer.

## Route 2 — OpenUtau-Chiaki CLI (best practical free singer)

- What: `chiakich/OpenUtau-chiaki` v1.2.1 (2026-12-09),
  `OpenUtau-Chiaki-cli-linux-x64.tar.gz` (544 MB) — OpenUtau.Cli
  headless + CHiAKi DiffSinger voicebank bundled, renders on CPU.
- Voice: CHiAKi v1.8.1, free, **28 languages incl. English**,
  songs made with her may be used commercially (see terms.txt).
  Range C3–G5. Vocoder Apache 2.0.
- Install: download + unpack only, no torch, no .NET build,
  no GUI. Needs a `.ustx` project (MCP server / compose tool
  makes one from notes + lyrics).
- Cost: 544 MB download (~20 min at measured speed).
- Status 2026-12-11: downloading in background.
- Verdict: the best free route for actual English songs on this VM.
  Try this first for any real song.

## Route 3 — DiffSinger ONNX voicebanks, direct onnxruntime

- What: drive a DiffSinger ONNX voicebank (acoustic.onnx +
  vocoder) with onnxruntime, no torch, no OpenUtau GUI.
  Known-good banks (verified by the Lilypond skill pipeline):
  TIGER v102 (540 MB), CANARY v106 (520 MB), TRITON v106 (518 MB),
  LIEE Immortal Idol MM 2.8 (283 MB).
- Install: onnxruntime wheel (~15 MB) + voicebank (~300–540 MB)
  + a small driver script (lyrics + notes -> phoneme timeline ->
  ONNX -> vocoder). Reference scripts exist in
  `SteliosRapt/lilypond-music-agents-skill` (sing.py etc.).
- Terms: most English banks are **non-commercial**, some forbid
  redistribution; community NSF-HiFiGAN vocoders are CC BY-NC-SA 4.0.
- Verdict: lightest local route after Chiaki CLI; fallback if
  Routes 1–2 fail. Not attempted yet.

## Route 4 — VOICEVOX (free, Japanese-focused)

- What: free TTS + singing (humming) engine, Linux builds,
  engine runs as a local HTTP server. Per-character terms.
- Limit: Japanese mainly; English singing is weak/limited, and
  the "singing" is a speaking voice made to hum — not a real
  singer voice. GUI editor is the main way; headless song API
  exists but is poorly documented.
- Verdict: backup only, not the singer for English/Hindi songs.

## Route 5 — Sinsy (free web service, zero install)

- What: Nagoya Institute of Technology free web singing
  synthesis — MusicXML in, sung WAV out.
- Limit: HMM-based, dated/robotic quality; Japanese + English;
  web form / CGI, no official API, rate/availability not
  guaranteed; not a local endpoint.
- Verdict: quick test only, never the pipeline.

## Route 6 — NNSVS + ENUNU / NEUTRINO / classic UTAU

- NNSVS + ENUNU: open source, but needs training a voice from
  data + GPU time — weeks of work, not a shortcut.
- NEUTRINO: free neural SVS, 10 free voices, Japanese only.
- Classic UTAU: Windows-only, concatenative, dated quality.
- Verdict: not worth it while Routes 1–3 exist.

## Route 7 — Hosted free demos (no install, no durability)

- HuggingFace Space `Silentlin/DiffSinger` (interactive demo,
  Gradio API) — free, but depends on the Space staying live;
  not a repo endpoint, only a way to hear DiffSinger quickly.
- Suno/Udio free tiers: need user accounts, generate whole
  songs, not a controllable lyrics+MIDI singing endpoint.
- Verdict: listening test only.

## Route 8 — ElevenLabs free tier (NOT singing)

- 10,000 credits/month free, but TTS/speech only — it does not
  sing MIDI + lyrics. Useful only for Scribe ASR to measure WER,
  and only after the user creates a free account + API key.
- User step if needed: create free account at elevenlabs.io,
  make an API key, share the key via the secure flow — never
  in chat. No account created on his behalf.

## Already owned (no new cost)

- Fish Audio "Priyanshu v2" clone (Hindi, free plan) — TTS
  narration, not singing.
- Kokoro TTS (local) — narration, not singing.
- Repo synth (`synth.js`) — planned melodies with vibrato,
  a synthesizer, not a learned voice.
- Lawful data: LibriVox public-domain audio, Gutenberg text,
  Common Voice (CC0), LibriSpeech (CC BY 4.0), synthetic pairs,
  Caruso public-domain arias.

## Decision (2026-12-11)

1. Finish Route 1 (DiffSinger PyTorch) as the endpoint proof.
2. Finish Route 2 (Chiaki CLI) as the practical English singer.
3. If both fail, Route 3 (ONNX voicebank) next.
4. Publish to `gravion-ux/vocals` only on a real sung output +
   tests pass + CI/CodeQL green, honest commit message, credit
   only Priyanshu Kumar Thakur, no AI/boomax mention.
5. Never claim true singing model / Gemini-level without
   listening verification.
