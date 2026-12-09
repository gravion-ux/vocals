// Human-voice naturalness layer for Vocals (v1.9.0), by Priyanshu Kumar Thakur.
//
// Own implementation, no third-party voice model. This improves the
// naturalness of a synth/TTS-fed or recorded voice — prosody contour,
// vibrato, formant shaping and a breath layer. It is NOT a true singing
// model and does not turn browser TTS into a real human voice.
//
// Pure logic is exported for tests; WebAudio helpers at the bottom only
// run when a context is handed to them.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(Number(v)) ? Number(v) : lo));
const round = (v, places = 3) => Math.round(v * 10 ** places) / 10 ** places;

function hashSeed(str) {
  let h = 2166136261;
  const s = String(str ?? "");
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function humanSeededRandom(seed) {
  let a = (typeof seed === "number" ? seed >>> 0 : hashSeed(seed)) || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Humanize mapping: one 0..1 "de-robotize" amount bundles every control.
// 0 = fully off / transparent, 1 = strongest natural setting (still capped
// at human ranges — more is not more human past these values).
// ---------------------------------------------------------------------------
export function humanizeSettings(amount = 0.55) {
  const a = clamp(amount, 0, 1);
  return {
    amount: a,
    // Prosody
    declinationCents: round(90 * a, 1),        // pitch fall across a phrase
    phraseFinalLengthening: round(1 + 0.45 * a, 3), // last-word duration scale
    stressEmphasisCents: round(70 * a, 1),     // pitch lift on stressed words
    stressDurationScale: round(1 + 0.18 * a, 3),
    microJitterMs: round(28 * a, 1),           // timing humanization bound
    microPitchCents: round(14 * a, 1),         // per-word pitch wobble bound
    // Vibrato: rate stays in the natural 4.8–6 Hz band at every amount;
    // depth/onset/ramp are what the slider actually moves.
    vibrato: {
      rateHz: round(5.0 + 0.6 * a, 2),
      depthCents: round(38 * a, 1),
      onsetSec: round(0.32 - 0.17 * a, 3),     // delay before vibrato enters
      rampSec: round(0.45 - 0.15 * a, 3),      // smooth fade-in of depth
    },
    // Formant shaping amount 0..1 (scales peaking-filter gains).
    formantAmount: round(0.85 * a, 3),
    // Breath layer
    breath: {
      level: round(0.5 * a, 3),                // 0..0.5 gain ceiling
      durationSec: round(0.22 + 0.23 * a, 3),
      probability: a === 0 ? 0 : round(0.45 + 0.55 * a, 3),
    },
  };
}

// ---------------------------------------------------------------------------
// Prosody engine
// ---------------------------------------------------------------------------
const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "of", "to", "in", "on", "at", "for",
  "with", "is", "are", "was", "were", "be", "it", "its", "this", "that",
  "i", "you", "he", "she", "we", "they", "my", "your", "me", "him", "her",
  "us", "them", "as", "by", "from", "so", "if", "then", "than", "too",
  "hai", "hain", "ka", "ki", "ke", "me", "mein", "aur", "bhi", "ye", "yeh",
  "wo", "woh", "ne", "ko", "se", "par", "nahi", "nahin", "kya", "tha", "thi",
]);

// A word carries stress when it is a content word (not a stopword), is
// shouted (ALL CAPS) or capitalised mid-phrase. Short function words don't.
export function isStressedWord(word, index = 0) {
  const raw = String(word ?? "");
  const clean = raw.replace(/[^\p{L}\p{N}'-]/gu, "");
  if (!clean) return false;
  if (/^\p{Lu}{2,}$/u.test(clean)) return true;               // ALL CAPS emphasis
  if (index > 0 && /^\p{Lu}/u.test(clean)) return true;       // mid-phrase capital
  if (STOPWORDS.has(clean.toLowerCase())) return false;
  return clean.length >= 4;
}

// Deterministic micro timing jitter for word/phrase `index`, bounded by
// ±maxMs. Same seed + index = same jitter (reproducible takes).
export function microTimingJitterMs(seed, index, maxMs = 28) {
  const bound = clamp(maxMs, 0, 120);
  if (bound === 0) return 0;
  const rand = humanSeededRandom(`${seed}-jitter-${index}`);
  return round((rand() * 2 - 1) * bound, 1);
}

export function microPitchCents(seed, index, maxCents = 14) {
  const bound = clamp(maxCents, 0, 60);
  if (bound === 0) return 0;
  const rand = humanSeededRandom(`${seed}-pitch-${index}`);
  return round((rand() * 2 - 1) * bound, 1);
}

// Pitch/duration contour for one phrase.
// - Declination: pitch starts above the phrase mean and falls across it,
//   the single strongest "not a robot" cue in declarative speech.
// - Questions override the fall with a final rise; exclamations lift stress.
// - Stressed words get a pitch + duration emphasis bump.
// - Phrase-final lengthening: last word stretches (penultimate a little),
//   exactly how speakers signal a phrase boundary.
// Returns one point per word: { word, index, t, cents, durationScale,
// stress, jitterMs } where t is 0..1 phrase position.
export function pitchContour(phrase, { humanize = 0.55, seed = "vocals", settings = null } = {}) {
  const s = settings ?? humanizeSettings(humanize);
  const text = String(phrase ?? "").trim();
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const isQuestion = /\?\s*["')\]]*$/.test(text);
  const isExclaim = /!\s*["')\]]*$/.test(text);
  const n = words.length;
  return words.map((word, i) => {
    const t = n === 1 ? 0 : i / (n - 1);
    // Declination line: +55% of the fall at the start, -45% at the end.
    let cents = s.declinationCents * (0.55 - t);
    if (isQuestion && t > 0.6) cents += s.declinationCents * 0.9 * ((t - 0.6) / 0.4);
    const stress = isStressedWord(word, i);
    if (stress) cents += s.stressEmphasisCents * (isExclaim ? 1.35 : 1);
    cents += microPitchCents(seed, i, s.microPitchCents);
    let durationScale = stress ? s.stressDurationScale : 1;
    if (i === n - 1) durationScale *= s.phraseFinalLengthening;
    else if (i === n - 2) durationScale *= 1 + (s.phraseFinalLengthening - 1) * 0.4;
    return {
      word, index: i, t: round(t, 3),
      cents: round(cents, 1),
      durationScale: round(durationScale, 3),
      stress,
      jitterMs: microTimingJitterMs(seed, i, s.microJitterMs),
    };
  });
}

// Mean contour offset (cents) — what an utterance-level TTS pitch can use.
export function contourMeanCents(contour = []) {
  if (!contour.length) return 0;
  return round(contour.reduce((a, p) => a + p.cents, 0) / contour.length, 1);
}

export function centsToRatio(cents) {
  return Math.pow(2, (Number(cents) || 0) / 1200);
}

// Split text into phrases for delivery/breath scheduling: sentences first
// (incl. Hindi danda), long ones at commas/semicolons.
export function splitPhrases(text) {
  const t = String(text ?? "").trim();
  if (!t) return [];
  const raw = t.match(/[^.!?…।]+[.!?…।]+["')\]]*|[^.!?…।]+$/g) || [t];
  const out = [];
  for (const sentence of raw) {
    const s = sentence.trim();
    if (!s) continue;
    if (s.length <= 120) { out.push(s); continue; }
    for (const part of s.split(/(?<=[,;:—–])\s+/)) {
      if (part.trim()) out.push(part.trim());
    }
  }
  return out;
}

function basePauseMs(phrase) {
  if (/…|\.\.\./.test(phrase)) return 520;
  if (/[!?।]["')\]]*$/.test(phrase)) return 380;
  if (/\.$/.test(phrase)) return 340;
  if (/[,;:—–-]$/.test(phrase)) return 190;
  return 260;
}

// Full human delivery plan: per-phrase pitch/rate for utterance TTS, the
// word contour behind it, jittered pauses and the breath before each
// phrase (except the first). humanize 0 reproduces flat delivery.
export function planHumanDelivery(text, { humanize = 0.55, basePitch = 1, baseRate = 1, seed = "vocals", breathLevel = null } = {}) {
  const s = humanizeSettings(humanize);
  const phrases = splitPhrases(text);
  const breaths = breathSchedule(phrases, { settings: s, seed, level: breathLevel });
  const breathBefore = new Map(breaths.map((b) => [b.beforeIndex, b]));
  return phrases.map((phrase, i) => {
    const contour = pitchContour(phrase, { settings: s, seed: `${seed}-${i}` });
    const meanCents = contourMeanCents(contour);
    // Phrase-final lengthening slows the phrase a touch overall.
    const lengthen = 1 + (s.phraseFinalLengthening - 1) * 0.25;
    return {
      text: phrase,
      index: i,
      contour,
      meanCents,
      pitch: round(clamp(basePitch * centsToRatio(meanCents), 0.5, 2), 4),
      rate: round(clamp(baseRate / lengthen, 0.5, 1.8), 4),
      pauseMs: Math.max(60, Math.round(basePauseMs(phrase) + microTimingJitterMs(seed, 1000 + i, s.microJitterMs))),
      breathBefore: breathBefore.get(i) ?? null,
    };
  });
}

// ---------------------------------------------------------------------------
// Vibrato: delayed onset, smoothstep depth ramp, natural rate band.
// ---------------------------------------------------------------------------
export function vibratoEnvelope(seconds, { onsetSec = 0.2, rampSec = 0.35 } = {}) {
  const t = Number(seconds) || 0;
  const onset = clamp(onsetSec, 0, 2);
  const ramp = Math.max(0.01, clamp(rampSec, 0.01, 2));
  if (t <= onset) return 0;
  const x = clamp((t - onset) / ramp, 0, 1);
  return round(x * x * (3 - 2 * x), 4); // smoothstep — no audible switch-on
}

// Pitch offset (cents) at time t inside a held note/phrase. A gentle
// second harmonic keeps the wobble from sounding like a perfect LFO.
export function vibratoOffsetCents(seconds, { rateHz = 5.4, depthCents = 30, onsetSec = 0.2, rampSec = 0.35, phase = 0 } = {}) {
  const t = Number(seconds) || 0;
  const rate = clamp(rateHz, 3.5, 8);
  const depth = clamp(depthCents, 0, 80);
  if (depth === 0) return 0;
  const env = vibratoEnvelope(t, { onsetSec, rampSec });
  if (env === 0) return 0;
  const ph = 2 * Math.PI * rate * Math.max(0, t - clamp(onsetSec, 0, 2)) + phase;
  return round((Math.sin(ph) + 0.18 * Math.sin(2 * ph + 0.6)) / 1.18 * depth * env, 2);
}

// Sampled vibrato curve for UI/tests: [{ t, cents, envelope }].
export function vibratoCurve(durationSec = 1.5, opts = {}, stepSec = 0.05) {
  const dur = clamp(durationSec, 0.05, 10);
  const step = clamp(stepSec, 0.005, 0.5);
  const out = [];
  for (let t = 0; t <= dur + 1e-9; t += step) {
    out.push({
      t: round(t, 3),
      cents: vibratoOffsetCents(t, opts),
      envelope: vibratoEnvelope(t, opts),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Formant shaping: vowel F1/F2 (F3) presets as peaking-filter plans.
// Frequencies are classic average adult vowel formants (Hz); gains/Q are
// gentle so shaping colours the voice instead of turning it into a synth.
// ---------------------------------------------------------------------------
export const FORMANT_PRESETS = {
  neutral: { label: "Neutral (no vowel colour)", f1: 500, f2: 1500, f3: 2500, q1: 1.1, q2: 1.4, q3: 1.8, gain1Db: 1.5, gain2Db: 1.2, gain3Db: 0.8 },
  a: { label: "a — open (father)", f1: 730, f2: 1090, f3: 2440, q1: 1.0, q2: 1.3, q3: 1.8, gain1Db: 4, gain2Db: 3, gain3Db: 1 },
  e: { label: "e — mid front (bed)", f1: 530, f2: 1840, f3: 2480, q1: 1.1, q2: 1.5, q3: 1.8, gain1Db: 3, gain2Db: 3.5, gain3Db: 1 },
  i: { label: "i — close front (see)", f1: 270, f2: 2290, f3: 3010, q1: 1.2, q2: 1.6, q3: 2.0, gain1Db: 2.5, gain2Db: 4, gain3Db: 1.5 },
  o: { label: "o — mid back (go)", f1: 570, f2: 840, f3: 2410, q1: 1.0, q2: 1.2, q3: 1.8, gain1Db: 4, gain2Db: 2.5, gain3Db: 0.8 },
  u: { label: "u — close back (too)", f1: 300, f2: 870, f3: 2240, q1: 1.2, q2: 1.3, q3: 1.8, gain1Db: 3.5, gain2Db: 2.5, gain3Db: 0.8 },
  warm: { label: "Warm narrator", f1: 420, f2: 1100, f3: 2400, q1: 0.9, q2: 1.1, q3: 1.6, gain1Db: 3.5, gain2Db: 1.8, gain3Db: 0.5 },
  bright: { label: "Bright presence", f1: 520, f2: 1900, f3: 2900, q1: 1.0, q2: 1.4, q3: 1.8, gain1Db: 2, gain2Db: 3.5, gain3Db: 2 },
};

export function formantPreset(name = "neutral") {
  return FORMANT_PRESETS[String(name).toLowerCase()] ?? FORMANT_PRESETS.neutral;
}

// Biquad plan for a vowel at a shaping amount (0 = transparent, gains 0).
// Frequencies are clamped below Nyquist for the given sample rate.
export function formantFilterPlan(vowel = "neutral", amount = 0.5, sampleRate = 44100) {
  const p = formantPreset(vowel);
  const a = clamp(amount, 0, 1);
  const nyquist = Math.max(1000, (Number(sampleRate) || 44100) / 2 - 100);
  const band = (frequency, q, gainDb) => ({
    type: "peaking",
    frequency: Math.round(clamp(frequency, 60, nyquist)),
    q: round(clamp(q, 0.4, 8), 2),
    gainDb: round(gainDb * a, 2),
  });
  return [band(p.f1, p.q1, p.gain1Db), band(p.f2, p.q2, p.gain2Db), band(p.f3, p.q3, p.gain3Db)];
}

// Dominant vowel of a word (for per-word formant hints); null if none.
export function detectVowel(word) {
  const m = String(word ?? "").toLowerCase().match(/[aeiou]/g);
  if (!m) return null;
  const counts = {};
  for (const v of m) counts[v] = (counts[v] ?? 0) + 1;
  return Object.entries(counts).sort((x, y) => y[1] - x[1])[0][0];
}

// ---------------------------------------------------------------------------
// Breath layer: filtered-noise breaths between phrases.
// ---------------------------------------------------------------------------
// Raised-cosine breath envelope (0..1): soft inhale swell, no clicks.
export function breathEnvelope(t, durationSec = 0.35) {
  const dur = Math.max(0.05, Number(durationSec) || 0.35);
  const x = clamp((Number(t) || 0) / dur, 0, 1);
  return round(Math.sin(Math.PI * x) ** 2, 4);
}

// Schedule breaths between phrases. Level 0 (or humanize 0) = no breaths.
// A breath lands before phrase i (i >= 1) when the seeded draw passes the
// probability; longer previous phrases make a breath more likely/deeper,
// like a real speaker refilling after a long line.
export function breathSchedule(phrases = [], { humanize = 0.55, settings = null, seed = "vocals", level = null } = {}) {
  const s = settings ?? humanizeSettings(humanize);
  const lvl = level === null ? s.breath.level : clamp(level, 0, 0.8);
  if (lvl <= 0 || phrases.length < 2) return [];
  const rand = humanSeededRandom(`${seed}-breath`);
  const out = [];
  for (let i = 1; i < phrases.length; i++) {
    const prevWords = String(phrases[i - 1]).split(/\s+/).filter(Boolean).length;
    const longBoost = clamp((prevWords - 6) / 24, 0, 0.35);
    const probability = clamp(s.breath.probability + longBoost, 0, 1);
    if (rand() > probability) continue;
    const depth = 0.7 + rand() * 0.5 + longBoost; // longer line, deeper breath
    out.push({
      beforeIndex: i,
      durationSec: round(clamp(s.breath.durationSec * depth, 0.12, 0.8), 3),
      gain: round(clamp(lvl * depth, 0, 0.8), 3),
      filterHz: Math.round(900 + rand() * 700),
      q: round(0.7 + rand() * 0.5, 2),
    });
  }
  return out;
}

// Breath start times spread across a rendered voice buffer: phrase
// boundaries are placed proportionally to phrase word counts, and each
// breath starts just before its phrase (clamped inside the buffer).
export function breathTimesForBuffer(phrases = [], durationSec = 0, opts = {}) {
  const dur = Number(durationSec) || 0;
  if (dur <= 0 || phrases.length < 2) return [];
  const weights = phrases.map((p) => Math.max(1, String(p).split(/\s+/).filter(Boolean).length));
  const total = weights.reduce((a, b) => a + b, 0);
  const starts = [];
  let acc = 0;
  for (const w of weights) { starts.push((acc / total) * dur); acc += w; }
  return breathSchedule(phrases, opts).map((b) => ({
    ...b,
    startSec: round(clamp(starts[b.beforeIndex] - b.durationSec, 0, Math.max(0, dur - b.durationSec)), 3),
  }));
}

// ---------------------------------------------------------------------------
// WebAudio helpers (browser / OfflineAudioContext). Each returns the input
// node to connect a voice source into; the chain ends at `destination`.
// ---------------------------------------------------------------------------
export function createFormantChain(ctx, destination, { vowel = "neutral", amount = 0.5 } = {}) {
  const input = ctx.createGain();
  let node = input;
  for (const band of formantFilterPlan(vowel, amount, ctx.sampleRate)) {
    const f = ctx.createBiquadFilter();
    f.type = band.type; f.frequency.value = band.frequency;
    f.Q.value = band.q; f.gain.value = band.gainDb;
    node.connect(f); node = f;
  }
  node.connect(destination);
  return input;
}

// Vibrato as a modulated short delay: pitch ratio ≈ 1 − d(delay)/dt, so
// the LFO depth in seconds is derived from the wanted cents depth.
// Depth ramps in after the onset delay — no instant wobble on attack.
export function vibratoDelayDepthSec({ rateHz = 5.4, depthCents = 30 } = {}) {
  const rate = clamp(rateHz, 3.5, 8);
  const depth = clamp(depthCents, 0, 80);
  if (depth === 0) return 0;
  return round((centsToRatio(depth) - 1) / (2 * Math.PI * rate), 6);
}

export function createVibratoDelay(ctx, destination, { rateHz = 5.4, depthCents = 30, onsetSec = 0.2, rampSec = 0.35, startAt = null } = {}) {
  const input = ctx.createGain();
  const depthSec = vibratoDelayDepthSec({ rateHz, depthCents });
  if (depthSec === 0) { input.connect(destination); return input; }
  const delay = ctx.createDelay(0.05);
  delay.delayTime.value = 0.012;
  const lfo = ctx.createOscillator();
  lfo.type = "sine"; lfo.frequency.value = clamp(rateHz, 3.5, 8);
  const lfoGain = ctx.createGain();
  const t0 = startAt ?? ctx.currentTime;
  const onset = clamp(onsetSec, 0, 2);
  const ramp = Math.max(0.01, clamp(rampSec, 0.01, 2));
  lfoGain.gain.setValueAtTime(0, t0);
  lfoGain.gain.setValueAtTime(0, t0 + onset);
  // Smoothstep-ish ramp via two linear segments.
  lfoGain.gain.linearRampToValueAtTime(depthSec * 0.5, t0 + onset + ramp / 2);
  lfoGain.gain.linearRampToValueAtTime(depthSec, t0 + onset + ramp);
  lfo.connect(lfoGain); lfoGain.connect(delay.delayTime);
  input.connect(delay); delay.connect(destination);
  lfo.start(t0);
  return input;
}

// One filtered-noise breath at time `when` (ctx time). Envelope follows
// breathEnvelope's raised-cosine shape via setValueCurveAtTime.
export function scheduleBreath(ctx, destination, when, { durationSec = 0.35, gain = 0.2, filterHz = 1200, q = 0.9 } = {}) {
  const dur = clamp(durationSec, 0.08, 1.2);
  const peak = clamp(gain, 0, 0.8);
  if (peak === 0) return false;
  const frames = Math.max(1, Math.round(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < frames; i++) { // slightly pink-ish noise, less hissy
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28;
    data[i] = last * 1.8;
  }
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass"; filter.frequency.value = clamp(filterHz, 300, 4000); filter.Q.value = clamp(q, 0.3, 4);
  const g = ctx.createGain();
  const curve = new Float32Array(33);
  for (let i = 0; i < curve.length; i++) curve[i] = peak * breathEnvelope((i / (curve.length - 1)) * dur, dur);
  g.gain.setValueCurveAtTime(curve, when, dur);
  src.connect(filter); filter.connect(g); g.connect(destination);
  src.start(when); src.stop(when + dur + 0.05);
  return true;
}
