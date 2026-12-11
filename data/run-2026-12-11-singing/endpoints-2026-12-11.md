# Singing endpoint evaluation — 2026-12-11

Checked from this VM before any build (environment-first): network
~40 KB/s measured, 4 vCPU, 8 GB RAM, no GPU, no paid accounts.
Verdict: **no real singing endpoint is connected.** The only working
renderer on this VM is the local synth (see bottom). Nothing is faked.

## ACE Studio
- **Status: NOT usable without payment.**
- Artist $20.73/mo billed yearly (~$198.96/yr with the 20% discount
  showing); Artist Pro $22/mo billed yearly (~$264/yr). No free trial,
  no free plan — 7-day money-back guarantee instead (pay first, email
  support within 7 days for a refund). Sources: ACE Studio pricing page
  via search, checked 8 Dec 2026.
- Needs the user to sign up and pay. User budget is ₹0, so this is a
  **user decision**, not something the agent can connect.

## ElevenLabs
- **Status: NOT a singing endpoint.**
- Free plan exists: 10,000 credits/month, non-commercial, attribution
  required; Starter $6/mo for commercial use. But ElevenLabs is
  text-to-speech / speech-to-text / dubbing / music — it does **not**
  sing MIDI + lyrics with a chosen voice. It cannot be the singing
  endpoint for this pipeline.
- Useful side-note: its Scribe ASR (330 credits/min) could measure real
  WER, but that needs the user to create a free account and an API key
  first. Not connected here; no key exists on this VM.

## OpenUTAU
- **Status: NOT usable on this VM.**
- Free and open-source, but the Linux x64 AppImage is **283 MB**
  (~2 hours at this VM's measured ~40 KB/s), it is a GUI desktop app
  that cannot run or be verified headless here, and it still needs
  separate voicebank downloads. Download not attempted.

## DiffSinger
- **Status: NOT connected.**
- Free and open-source, CLI-capable in principle, but it needs PyTorch
  (CPU wheel ~200 MB+) plus a pretrained acoustic model and vocoder.
  The HuggingFace `diffsinger-mobile-onnx` repo's ONNX files are ~1 KB
  placeholders, not real models. A full install would take hours on
  this network and CPU-only inference would be slow; not attempted in
  this run's budget. This is the most promising free route to try next
  with a longer download window — but it is **not** connected or
  verified today.

## What actually renders here
- Local only: `synth.js` (Forge Synth) + `app.js` singing plan
  (lyrics → sections → timed notes with vibrato). It renders planned
  melodies with vibrato — it is a synthesizer, **not** a learned
  singing voice, and it does not sound like a human singer. No
  Gemini-level naturalness is claimed.

## Next step for a real endpoint
1. Cheapest real test: user creates a free ElevenLabs account (for
   Scribe ASR / WER measurement only) — still not singing.
2. Real singing: either the user pays ACE Studio Artist (~$199/yr,
   7-day refund window), or a DiffSinger install is attempted with a
   long download window (torch + model, several hours) on a machine
   with more bandwidth.
