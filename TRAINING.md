# Lawful training pipeline

Created by Priyanshu Kumar Thakur (Gravion).

Gravion AI (music/speech planning) and Vocals (rendering) train only on
lawful data: own/consented recordings, licensed, public-domain/CC and
synthetic data. Scraped copyrighted media and adult data are rejected by
the license gate in `training.js` — by construction, not by convention.

## Sources (verify licence at ingest time)

| Source | Kind | Licence | Pattern learned |
|---|---|---|---|
| Own recordings | speech/singing | own + consent | speaking, singing |
| Common Voice | speech | CC0 | speaking, pronunciation |
| LibriSpeech | speech | CC BY 4.0 | speaking |
| LibriVox | speech | public domain | podcast-style delivery |
| Project Gutenberg | text | public domain | writing/lyric structure |
| Free Music Archive | music | CC per track | singing, arrangement |
| Jamendo CC | music | CC per track | singing, arrangement |
| Synthetic (self-generated) | synthetic | own | all |
| Open Images | image | CC BY (verify per image) | image detail/HQ |
| COCO | image | CC BY 4.0 annotations | image detail/HQ |
| Unsplash/Pexels | image | platform licence | image detail/HQ |

HQ image detail comes from licensed high-resolution datasets above plus
self-generated synthetic pairs — resolution/detail supervision without
unlicensed or adult data.

## Pipeline

1. Collect items with `id`, content `hash`, `license`, and consent /
   per-track verification flags where required.
2. `buildManifest(items)` — license gate, dedupe by hash, deterministic
   80/10/10 train/val/test split (no leakage across runs).
3. `buildGravionTrainingJob({ manifest, task })` — speaking / singing /
   writing / image-detail job spec for Gravion AI with eval hook
   (WER, pitch-accuracy+WER, perplexity, FID+human review).
4. Evaluate on the held-out test split; never train on it. Report WER /
   pitch accuracy honestly; quality claims only after listening tests.

## Honest limits

This pipeline is the data + job-spec layer. It does not by itself make
the vocal a true singing model; naturalness still depends on the
rendering endpoint and on how much lawful, consented singing data is
actually ingested and trained on.
