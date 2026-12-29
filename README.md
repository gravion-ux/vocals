![Vocals](assets/banner.svg)

# Vocals

A modern premium web studio for voice + song creation — record or clone a voice, generate a beat, and mix & master a song, all in the browser.

## Features

- **Voice Lab** — record your voice (MediaRecorder) or upload a sample; script/lyrics editor; pronunciation fixer (`word=say-as` dictionary applied before speaking); local preview with browser voices, pitch and rate controls.
- **Human delivery engine** — scripts are normalized before speaking (numbers, abbreviations, symbols expanded; Hindi/Devanagari kept intact), split into breath-sized chunks, and spoken with a prosody plan: per-sentence pitch/rate variation, question/exclamation lifts, and breath pauses at commas, sentence ends and ellipses. Six emotion presets (Narrator, Happy, Sad, Calm, Energetic, Dramatic) reshape delivery; Hindi text auto-selects a Hindi voice.
- **Humanize / de-robotize (v1.9.0)** — original naturalness layer (`humanvoice.js`) with one Humanize slider bundling: a prosody engine (pitch contour with declination across each phrase, question final-rise, phrase-final lengthening, stress emphasis on content/capitalised words, seeded micro timing jitter + micro pitch wobble), vibrato with natural rate band, adjustable depth, delayed onset and smoothstep ramp-in (rendered as a modulated delay on recorded/AI voice), vowel formant shaping (F1/F2/F3 peaking-filter presets for a/e/i/o/u plus neutral/warm/bright), and a breath layer (filtered-noise inhales scheduled between phrases, adjustable level, deeper after longer lines). The slider sets the vibrato-depth / breath / formant sub-controls, which can then be tweaked independently. Preview speaks the human delivery plan with audible breaths; "Play humanized voice" and WAV export apply vibrato + formants + breaths to the loaded voice. Humanize 0 is fully transparent/flat.
- **Beat Lab** — procedural instrumental generator (WebAudio): mood, genre, BPM, key and seed. Same seed = same beat. Seeded pentatonic melody topline over the progression, genre swing (lofi lays back, pop stays straight), arrangement dynamics (intro/verse/chorus energy), and minor chords on minor degrees.
- **Mix & Master** — voice/beat gains, stereo pan, reverb, compression, then a mastering chain: DC removal, 70 Hz high-pass, mid/side stereo widening, loudness presets (Streaming −14 dB / Podcast −16 dB / Loud −11 dB), lookahead peak limiting, fades and TPDF-dithered 16-bit WAV export. MP4/WebM recording uses your browser's MediaRecorder and is labelled with the actual format produced.
- **Bring Your Own AI** — connect any OpenAI-compatible TTS endpoint with your own API key (stored only in your browser) for studio-grade voice quality. Endpoint URLs are validated before use (https anywhere, http only for localhost self-hosted servers like Kokoro), and browser voices are auto-ranked so natural/neural voices win. Long scripts are chunked sentence-by-sentence with timeout + retry and stitched seamlessly — point it at a self-hosted Kokoro server for fast, natural Hindi + English voices.
- **Singing layer** — `[Verse]` / `[Chorus]` lyrics parse into sections and expand into a full arrangement plan (intro → verse → pre-chorus → chorus → verse → final chorus → outro, 40 bars with per-section energy). Every lyric line gets a seeded melody contour on the song scale, beat timing, breath gaps, pitch contour and vibrato settings (rate, depth, onset — chorus lines sing wider than verse lines). Formant-safe pitch shifting keeps shifted vocals human, drum fills land on phrase transitions, and BYO singing endpoints (DiffSinger/OpenUTAU-style or OpenAI-compatible) are validated with the same https/localhost rules as TTS.
- **Gravion AI music bridge** — connects to Gravion AI's music module (model `gravion-audio`): requests are built in the exact brief shape that module parses (Kind / Duration / Mood / Request), carrying the expanded song structure, singing plan and melody topline for the render side. Instrumental requests go as scores with no singing plan; Gravion brief/plan responses parse back into fields. Gravion Audio guides the brief and arrangement — Vocals renders the audio.
- **Studio DAW (v1.7.0)** — full browser studio: channel rack step sequencer (8 channels: kick/snare/hat/clap noise drums + bass/keys/lead/pad oscillators), piano roll with key-snapped notes, 8-bar playlist/arrangement timeline, mixer (volume/pan/mute/solo/oscillator per channel + master), master FX chain (reverb, delay, EQ low/high shelves, compressor, distortion, chorus), master-volume automation lane, BPM/swing/key controls, computer-keyboard note input, project auto-save + JSON export/import, and offline WAV export of the full arrangement.
- **Instrumental plan (v1.6.0)** — `buildInstrumentalPlan` sizes intro/verse/pre-chorus/chorus/final-chorus/outro bars to a 2:15–2:40 target at about -14 LUFS, plus a `barish` rain-ballad genre (soft half-time pulse, sparse hats, eighth-note chord arpeggio) in the beat generator.
- **Production layer (v1.5.0)** — section arrangement map (intro → final chorus layer/energy plan), sidechain ducking curve for kick vs 808, per-section vocal chain settings (doubles, detune, harmony stack, reverb/delay sends, presence), scale-aware harmony notes in the song key, and a soft-knee glue-compression curve for the master bus.
- **Forge Synth plugin (v1.8.0)** — original WebAudio synthesizer (`synth.js`) built into the page: two oscillators (sine/triangle/sawtooth/square, octave, semitone, detune, level), unison up to 7 voices with detune + stereo spread, lowpass/highpass/bandpass/notch filter with resonance and its own ADSR envelope (amount in octaves), amp ADSR, LFO (4 shapes) routed to filter cutoff and pitch, feedback delay and generated-impulse reverb sends, master volume with a safety limiter, 6 factory presets plus save/load in localStorage and JSON export/import (every preset is validated and clamped on load), on-screen keyboard and computer-keyboard playing (A–L, Z/X octave shift; toggle hands A–L back to the Studio piano roll). Oscillators are bandlimited: each voice uses a `PeriodicWave` whose Fourier coefficients are computed in `synth.js` and truncated so the highest harmonic stays below Nyquist for that note — that reduces aliasing versus naive shapes, but it is not oversampling, and extreme resonance or fast pitch modulation can still alias in a browser. It is a browser instrument, not a VST/AU plugin, and it has no hardware MIDI input.
- **Lawful training pipeline (v1.10.0)** — `training.js` + `TRAINING.md`: Gravion AI training jobs built only from own/consented, licensed, public-domain/CC or synthetic data (Common Voice CC0, LibriSpeech CC BY, LibriVox/Gutenberg public domain, per-track CC music, licensed HQ image sets). License gate rejects unknown-license, scraped-copyrighted and adult data; manifest dedupes and splits 80/10/10 deterministically; eval hooks WER / pitch-accuracy / perplexity / FID.
- **Multi-track DAW timeline** — vocals/beat/harmony audio tracks (add more), drag clips to arrange, mute/solo/volume/pan per track, playhead + loop, mic recording with a takes list (select/add/delete), audio-clip upload, per-track FX rack (reverb, tempo delay, 3-band EQ, compressor, 6 presets), and offline export of the full mix WAV plus per-track stems. Everything runs in the browser; nothing is uploaded.
- **Pet companion** — Forge the orb pet reacts while you record, generate and export. Rename him anytime.

## Singing-clone pipeline (free, CPU-first)

Want the song sung in *your* voice? The documented route is
**guide vocal → voice conversion → mix** — see
[`docs/PIPELINE.md`](docs/PIPELINE.md) for the full guide:

1. **Guide vocal** — OpenUtau + DiffSinger (CPU, note-exact), your own sung
   take, or a song-generator stem. The guide carries the singing.
2. **Voice conversion** — an Applio/RVC model trained on your own recordings
   (~8 minutes of clean speech is enough for recognisable timbre; 15–30
   minutes of real singing is the big upgrade). Training is the only GPU
   step — [`notebooks/rvc-train-colab.ipynb`](notebooks/rvc-train-colab.ipynb)
   does it on a free Colab/Kaggle GPU; inference afterwards runs on CPU.
3. **Mix** — bring the converted vocal back into the Vocals studio and master
   to WAV.

Honest limit: conversion transfers timbre, not singing technique — no free
tool learns range, vibrato or diction at pitch from speech samples. Model
weights and personal audio are never committed to this repo.

## How it compares

| | Vocals (local) | Vocals (BYO endpoint) | Typical desktop TTS tools |
|---|---|---|---|
| Setup | Open one HTML file | Same + your endpoint URL/key | Install + model downloads |
| Hindi + English | Auto language detect, Hindi voice pick | Endpoint's voices (e.g. Kokoro) | Varies by model |
| Emotion / prosody | 6 presets, breath pauses, per-sentence variation | Presets shape chunking; endpoint renders | Model-dependent |
| Latency | Instant (browser TTS) | Chunked requests with progress | Model load + inference |
| Mixing/mastering | Built-in beat + loudness master + WAV | Same | Usually separate tools |
| Privacy | Nothing leaves the browser | Text goes only to your endpoint | Local |

## Honest quality notes

- **Local mode** = browser TTS preview + your recorded/uploaded voice + procedural beats + real WAV mix/export. It is free, private, and needs no key — but browser TTS will sound like browser TTS.
- **Studio-grade voice cloning** comes from BYO AI mode with your own API key and endpoint. Vocals itself ships no AI model.
- **Singing** — the singing layer plans melody, timing and vibrato and can drive your own singing endpoint; it is not itself a singing model, so local renders will not match a dedicated song-generation model's vocal naturalness.
- **Humanize** — improves the naturalness of a synth/TTS-fed or recorded voice (prosody, vibrato, formants, breaths); it is not a true singing model and does not make browser TTS sound like a real human. Utterance-level browser TTS can only use the phrase-mean pitch/rate, so the full word contour is heard best on a recorded/AI voice or a BYO endpoint render.
- AI-generated exports carry an `ai-generated` disclosure in the filename. A consent checkbox ("I own this voice or have permission to use it") gates clone/export actions.

## Usage

1. **Voice Lab** — record with your microphone or upload a voice sample, type or paste your script/lyrics, and use the pronunciation fixer (`word=say-as`) for words the voice gets wrong. Preview locally with browser voices and adjust pitch and rate.
2. **Beat Lab** — pick a mood, genre, BPM, key and seed, then generate. The same seed always produces the same beat, so note the seed to reproduce a take.
3. **Mix & Master** — set voice/beat gains, stereo pan, reverb, compression and normalization, then render offline and download the WAV. Video recording (MP4/WebM) uses your browser's MediaRecorder and is labelled with the format actually produced.
4. **Bring Your Own AI (optional)** — connect any OpenAI-compatible TTS endpoint with your own API key for studio-grade voice quality. The key is stored only in your browser. Tick the consent checkbox ("I own this voice or have permission to use it") to unlock clone/export actions; AI-generated exports carry an `ai-generated` disclosure in the filename.

5. **Forge Synth** — pick a factory preset or dial in your own oscillators, filter, envelopes, LFO and sends, then play the on-screen keys or your computer keyboard (A–L). Save presets in the browser or export them as JSON to share/backup.

Everything runs locally in your browser — no account, no uploads, no key required for local mode.

## Run it

Open `index.html` in a modern browser, or serve the folder:

```bash
npx serve .
```

## Reference mastering (optional, external tool)

The browser Mix & Master chain (Streaming −14 dB preset) is the default.
For a final polish you can also match a finished WAV to a reference track
whose loudness, tone and stereo width you like, using
[Matchering](https://github.com/sergree/matchering) — an independent
open-source project by Sergey Grishakov, licensed under GPL-3.0. It is not
part of Vocals and none of its code is included here; `tools/reference-master.py`
only calls it as a separately installed external tool, and Vocals works
exactly as before without it.

```bash
python3 -m venv .venv-master
.venv-master/bin/pip install matchering
.venv-master/bin/python tools/reference-master.py \
  --target my-mix.wav --reference reference-track.wav \
  --output my-mix-mastered.wav
```

The script prints RMS/peak and integrated LUFS (via ffmpeg, if present)
for target, reference and output. Only master audio you own or have the
rights to; the reference is analysed for loudness/tone/width only, nothing
of it is copied into the output. Streaming services normalise to about
−14 LUFS, so compare against the browser Streaming export and keep
whichever sits better.

## Tests

```bash
node --test tests/
```

## Credits

Created by **Priyanshu Kumar Thakur (Gravion)**. Pet companion: Forge.

## License

MIT
