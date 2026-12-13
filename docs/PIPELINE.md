# Singing-clone pipeline (free, CPU-first)

How to get a recognisable singing voice from a short set of your own speech
recordings, using only free/open tools. This is the pipeline this repo is built
around: **guide vocal → voice conversion → mix**. No model weights and no
personal audio are committed to this repository — you train your own model from
your own recordings and keep both outside git.

## The honest summary first

- **Timbre: yes.** ~8 minutes of clean speech is close to the ≥10 minutes
  RVC recommends, and is enough to train a usable voice-conversion model that
  stamps your vocal timbre onto a guide vocal.
- **A true singing voice: no.** No free tool learns singing technique —
  range, vibrato, breath control, diction at pitch — from speech samples.
  The singing itself must come from the guide vocal; conversion only changes
  *whose* voice it sounds like.
- Expect artifacts on high or long notes your speech never covered, and
  weaker consonants at pitch if the guide language differs from your
  training speech.
- **Upgrade path:** record 15–30 minutes of actual singing (scales and
  phrases across your range) and retrain. That is the single biggest quality
  jump available, and it is free.

## Pipeline at a glance

```
lyrics + melody
      │
      ▼
1. GUIDE VOCAL   OpenUtau + DiffSinger voicebank (CPU, note-exact)
                 — or your own sung take, or a song-generator stem
      │
      ▼
2. CONVERSION    Applio / RVC model trained on your recordings
                 (train once on free GPU, infer on CPU)
      │
      ▼
3. MIX           Vocals studio: beat, gains, reverb, loudness master, WAV
```

## Step 1 — Guide vocal (the singing)

The guide carries pitch, timing, vibrato and phrasing, so make it good.

- **OpenUtau + DiffSinger** (recommended): OpenUtau is a free, MIT-licensed
  singing editor with a native Linux build; DiffSinger voicebanks render
  through ONNX on CPU. You type lyrics on notes and get a note-exact vocal.
  Caveats: voicebank quality and licence vary per bank (many are
  CC-BY-NC-SA — check the bank's terms before any commercial release), and
  there is no mature Hindi DiffSinger bank; Hindi lyrics usually need
  phoneme-level manual work or a guide in another language.
- **Your own sung take**: if you can sing the line roughly in tune, record
  it. Conversion fixes timbre, not pitch — but a real human guide has the
  best phrasing. Light pitch correction before conversion helps.
- **Song-generator stem**: ACE-Step 1.5 (MIT code and weights) can draft a
  full song with vocals, but needs a GPU in practice — use a free Colab/HF
  session, export the vocal stem, and convert that.

## Step 2 — Voice conversion (your timbre)

**Applio** (friendlier RVC fork, MIT) or **RVC WebUI** (MIT) are the
foundation: actively maintained, CPU inference, no licence traps. Avoid
building on archived/GPL alternatives (Seed-VC, so-vits-svc) for anything you
plan to maintain or monetise.

### Training data

- Use only recordings of **your own voice** (or a voice you have explicit
  permission to clone).
- Cleanest material wins: low room noise, no music underneath, consistent
  mic distance. Light denoise is fine; heavy processing hurts.
- ~8 minutes of clean speech works; 10–30 minutes is better; adding real
  singing (15–30 min) is best.
- Slice into short clips (the trainer does this), keep sample rate
  consistent (40 kHz or 48 kHz), mono WAV.

### Training (the only GPU step)

Training is the one step that wants a GPU. Free options:

- **Google Colab / Kaggle** free GPU sessions — use
  [`notebooks/rvc-train-colab.ipynb`](../notebooks/rvc-train-colab.ipynb)
  in this repo: upload your sliced dataset zip, train, download the
  `.pth` model + `.index` file. Free sessions disconnect; the notebook
  checkpoints to Drive/Kaggle output so you can resume.
- **CPU training** is possible but slow (reported ~6 min/epoch on a
  24-thread Xeon; ~200 epochs ≈ 20 h). Only as a last resort.

Suggested settings for a small dataset: pitch guidance **on**, RMVPE F0
extractor, 200–300 epochs with checkpoints every 25–50, then pick the
checkpoint that sounds best — more epochs past a point overfits and sounds
worse, especially on 8 minutes of data.

### Inference (CPU is fine)

Once trained, conversion runs on CPU: a few GB of RAM is enough, and
rendering is roughly realtime-to-minutes per song depending on the machine.
In Applio/RVC: load model + index, feed the guide vocal, set pitch shift so
the guide sits in your natural range, index rate ~0.5–0.75 (higher = more
of your timbre, more artifacts), and export WAV.

## Step 3 — Mix

Bring the converted vocal back into the Vocals studio: Beat Lab for the
instrumental, Mix & Master for gains/pan/reverb/compression and the
loudness presets (−14 dB streaming / −16 dB podcast / −11 dB loud), then
export WAV. AI-generated exports carry the `ai-generated` disclosure in the
filename — keep it.

## Hindi notes

- Narration/guide speech in Hindi: Kokoro-82M (Apache-2.0, CPU, 4 Hindi
  voices) is the flagship free local option; IndicF5 (AI4Bharat, MIT) does
  reference-based cloning across 11 Indian languages but is slow on CPU.
- Singing in Hindi: no mature Hindi DiffSinger bank exists yet, so the
  practical routes are your own sung guide, manual phoneme editing in
  OpenUtau, or a song-generator stem — then conversion as above.
- Check licences before monetising: several popular TTS/singing weights
  (F5-TTS, Fish Speech, IndexTTS) are non-commercial despite open code.

## What not to commit

Model weights (`.pth`, `.index`, checkpoints), training audio and converted
renders of a real person's voice stay **out of git** — see `.gitignore`.
Share the pipeline and the notebook; keep the voice itself private unless
the voice owner explicitly agrees otherwise.

## References

- OpenUtau — https://github.com/openutau/OpenUtau
- DiffSinger (OpenVPI fork) — https://github.com/openvpi/DiffSinger
- Applio — https://github.com/IAHispano/Applio
- RVC WebUI — https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI
- ACE-Step 1.5 — https://github.com/ACE-Step/ACE-Step-1.5
- Kokoro — https://github.com/hexgrad/kokoro
