// Vocals — pure logic (exported for tests) + browser UI (guarded).
import {
  humanizeSettings, planHumanDelivery, splitPhrases, breathTimesForBuffer,
  createFormantChain, createVibratoDelay, scheduleBreath,
} from "./humanvoice.js";

export function hashSeed(str) {
  let h = 2166136261;
  const s = String(str ?? "");
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function seededRandom(seed) {
  let a = (typeof seed === "number" ? seed >>> 0 : hashSeed(seed)) || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function parsePronunciation(text) {
  const dict = {};
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const m = line.match(/^\s*([^=\s]+)\s*=\s*(.+?)\s*$/);
    if (m) dict[m[1].toLowerCase()] = m[2];
  }
  return dict;
}

export function applyPronunciation(text, dict = {}) {
  return String(text ?? "").replace(/[A-Za-z][A-Za-z'-]*/g, (w) => {
    const rep = dict[w.toLowerCase()];
    if (!rep) return w;
    return /^[A-Z]/.test(w) ? rep.charAt(0).toUpperCase() + rep.slice(1) : rep;
  });
}

export const KEY_OFFSETS = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };

const PROGRESSIONS = {
  happy: [0, 7, 9, 5],
  sad: [9, 5, 0, 7],
  chill: [0, 9, 5, 7],
  energetic: [0, 0, 7, 9],
  cinematic: [9, 7, 5, 4],
};

// Chord quality per scale degree (semitone offset from key root):
// minor degrees get a minor third so sad/cinematic beats actually sound minor.
const MINOR_DEGREES = new Set([2, 4, 9]);
export function chordNotes(root, degree) {
  const third = MINOR_DEGREES.has(((degree % 12) + 12) % 12) ? 15 : 16;
  return [root + degree + 12, root + degree + third, root + degree + 19];
}

export function generateBeatPattern({ seed = 1, mood = "chill", genre = "lofi", bpm = 90, key = "C", bars = 4 } = {}) {
  const rand = seededRandom(seed);
  const root = 48 + (KEY_OFFSETS[key] ?? 0);
  const prog = PROGRESSIONS[mood] ?? PROGRESSIONS.chill;
  const stepsPerBar = 16;
  const drums = { kick: [], snare: [], hat: [] };
  const bass = [];
  const chords = [];
  const arpeggio = [];
  for (let bar = 0; bar < bars; bar++) {
    const base = bar * stepsPerBar;
    const chordRoot = root + prog[bar % prog.length];
    const notes = chordNotes(root, prog[bar % prog.length]);
    chords.push({ step: base, notes });
    if (genre === "barish" || genre === "cinematic") {
      const shape = [0, 1, 2, 1, 0, 1, 2, 1];
      shape.forEach((idx, i) => arpeggio.push({ step: base + i * 2, note: notes[idx] + 12, velocity: 0.55 + (i % 4) * 0.1 }));
    }
    for (let s = 0; s < stepsPerBar; s++) {
      const step = base + s;
      if (genre === "trap") {
        if (s === 0 || s === 7 || s === 10) drums.kick.push(step);
        if (s === 8) drums.snare.push(step);
        if (s % 2 === 0 || rand() > 0.8) drums.hat.push(step);
      } else if (genre === "pop") {
        if (s % 4 === 0) drums.kick.push(step);
        if (s === 4 || s === 12) drums.snare.push(step);
        if (s % 2 === 0) drums.hat.push(step);
      } else if (genre === "barish") { // rain ballad: soft half-time pulse, sparse hats
        if (s === 0 || s === 8) drums.kick.push(step);
        if (s === 4 || s === 12) drums.snare.push(step);
        if (s % 4 === 2) drums.hat.push(step);
      } else if (genre === "cinematic") {
        if (s === 0) drums.kick.push(step);
        if (s === 8 && rand() > 0.4) drums.snare.push(step);
      } else { // lofi
        if (s === 0 || s === 10) drums.kick.push(step);
        if (s === 4 || s === 12) drums.snare.push(step);
        if (s % 4 === 2 || rand() > 0.85) drums.hat.push(step);
      }
      if (s % 4 === 0) bass.push({ step, note: chordRoot });
      else if (s === 14 && rand() > 0.5) bass.push({ step, note: chordRoot + 7 });
    }
  }
  const fills = [];
  for (let bar = 0; bar < bars; bar++) fills.push(...drumFillSteps(bar, bars));
  return { seed, mood, genre, bpm, key, bars, stepsPerBar, totalSteps: bars * stepsPerBar, drums, bass, chords, arpeggio, fills };
}

export function noteToFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

export function normalizeSamples(samples, peak = 0.89) {
  const out = Float32Array.from(samples);
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  if (max > 0) { const g = peak / max; for (let i = 0; i < out.length; i++) out[i] *= g; }
  return out;
}

export function mixGainPan(left, right, gain = 1, pan = 0) {
  const p = Math.max(-1, Math.min(1, pan));
  const l = Math.cos(((p + 1) * Math.PI) / 4) * gain;
  const r = Math.sin(((p + 1) * Math.PI) / 4) * gain;
  return [left * l, right * r];
}

export function encodeWav(channels, sampleRate = 44100) {
  const numCh = channels.length;
  const frames = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = frames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, "RIFF"); view.setUint32(4, 36 + dataSize, true); writeStr(8, "WAVE");
  writeStr(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); writeStr(36, "data"); view.setUint32(40, dataSize, true);
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numCh; c++) {
      const dither = (Math.random() + Math.random() - 1) / 32768; // TPDF dither
      const v = Math.max(-1, Math.min(1, channels[c][i] + dither));
      view.setInt16(off, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      off += 2;
    }
  }
  return new Uint8Array(buffer);
}

export function canCloneOrExport({ consent = false, hasText = false } = {}) {
  return Boolean(consent && hasText);
}

export function exportFilename(base = "vocals", aiGenerated = false, ext = "wav") {
  const clean = String(base).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "vocals";
  return aiGenerated ? `${clean}-ai-generated.${ext}` : `${clean}.${ext}`;
}

// ---------------- Speech quality: normalization, prosody, emotion ----------------

const ABBREVIATIONS = {
  "dr.": "Doctor", "mr.": "Mister", "mrs.": "Missus", "ms.": "Miss",
  "st.": "Street", "vs.": "versus", "etc.": "et cetera", "e.g.": "for example",
  "i.e.": "that is", "approx.": "approximately", "dept.": "department",
};

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

export function numberToWords(n) {
  n = Math.trunc(Math.abs(Number(n) || 0));
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + numberToWords(n % 100) : "");
  if (n < 10000) return numberToWords(Math.floor(n / 1000)) + " thousand" + (n % 1000 ? " " + numberToWords(n % 1000) : "");
  return String(n); // very large numbers: leave digits, TTS engines handle them
}

// Make raw script text speakable: expand abbreviations/numbers/symbols,
// strip markdown and URLs, keep Devanagari (Hindi) text untouched.
export function normalizeTextForSpeech(text) {
  let t = String(text ?? "");
  t = t.replace(/https?:\/\/\S+/g, " ");                       // URLs are not speakable
  t = t.replace(/[*_`#>|]/g, " ");                             // markdown noise
  t = t.replace(/&/g, " and ");
  t = t.replace(/(\d+(?:\.\d+)?)\s*%/g, (_, n) => `${spokenNumber(n)} percent`);
  t = t.replace(/\$\s?(\d+(?:\.\d+)?)/g, (_, n) => `${spokenNumber(n)} dollars`);
  t = t.replace(/\b\d{1,4}\b/g, (n) => numberToWords(Number(n)));
  t = t.replace(/\b(?:Dr|Mr|Mrs|Ms|St|vs|etc|approx|dept)\./gi, (m) => ABBREVIATIONS[m.toLowerCase()] ?? m);
  t = t.replace(/\be\.g\./gi, "for example").replace(/\bi\.e\./gi, "that is");
  t = t.replace(/\s+/g, " ").trim();
  return t;
}

function spokenNumber(n) {
  const [int, frac] = String(n).split(".");
  let out = numberToWords(Number(int));
  if (frac) out += " point " + [...frac].map((d) => ONES[Number(d)]).join(" ");
  return out;
}

export function detectLanguage(text) {
  const s = String(text ?? "");
  const devanagari = (s.match(/[\u0900-\u097F]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  if (devanagari > 0 && devanagari >= latin * 0.3) return "hi";
  return "en";
}

// Split into speakable chunks: sentences first (incl. Hindi danda ।),
// then long sentences at commas/semicolons so the voice can breathe.
export function splitSentences(text) {
  const t = String(text ?? "").trim();
  if (!t) return [];
  const raw = t.match(/[^.!?…।]+[.!?…।]+["')\]]*|[^.!?…।]+$/g) || [t];
  const out = [];
  for (const sentence of raw) {
    const s = sentence.trim();
    if (!s) continue;
    if (s.length <= 120) { out.push(s); continue; }
    let buf = "";
    const pushBuf = () => { if (buf.trim()) out.push(buf.trim()); buf = ""; };
    for (const part of s.split(/(?<=[,;:—–-])\s+/)) {
      if (part.length > 120) { // no punctuation to breathe at: split on words
        pushBuf();
        let w = "";
        for (const word of part.split(/\s+/)) {
          if ((w + " " + word).trim().length > 120 && w) { out.push(w.trim()); w = word; }
          else w = w ? `${w} ${word}` : word;
        }
        buf = w;
      } else if ((buf + " " + part).trim().length > 120 && buf) { pushBuf(); buf = part; }
      else buf = buf ? `${buf} ${part}` : part;
    }
    pushBuf();
  }
  return out;
}

export const EMOTIONS = {
  narrator:  { pitch: 1.0,  rate: 0.98, variation: 0.05, pauseScale: 1.0 },
  happy:     { pitch: 1.12, rate: 1.06, variation: 0.09, pauseScale: 0.8 },
  sad:       { pitch: 0.9,  rate: 0.88, variation: 0.04, pauseScale: 1.35 },
  calm:      { pitch: 0.96, rate: 0.92, variation: 0.03, pauseScale: 1.25 },
  energetic: { pitch: 1.08, rate: 1.12, variation: 0.1,  pauseScale: 0.7 },
  dramatic:  { pitch: 0.94, rate: 0.9,  variation: 0.12, pauseScale: 1.5 },
};

function pauseAfter(chunk) {
  if (/…|\.\.\./.test(chunk)) return 520;
  if (/[!?।]$/.test(chunk)) return 380;
  if (/\.$/.test(chunk)) return 340;
  if (/[,;:—–-]$/.test(chunk)) return 190;
  return 260;
}

// Build a prosody plan: per-chunk pitch/rate with seeded natural variation
// and breath pauses, so speech never sounds like one flat robotic line.
export function buildProsodyPlan(text, { emotion = "narrator", basePitch = 1, baseRate = 1, seed = "vocals" } = {}) {
  const preset = EMOTIONS[emotion] ?? EMOTIONS.narrator;
  const rand = seededRandom(seed);
  const chunks = splitSentences(text);
  return chunks.map((chunk, i) => {
    const drift = (rand() * 2 - 1) * preset.variation;
    const questionLift = /\?$/.test(chunk) ? 0.06 : 0;
    const exclaimLift = /!$/.test(chunk) ? 0.04 : 0;
    return {
      text: chunk,
      pitch: clamp(basePitch * preset.pitch * (1 + drift) + questionLift + exclaimLift, 0.5, 2),
      rate: clamp(baseRate * preset.rate * (1 + drift * 0.7), 0.5, 1.8),
      pauseMs: Math.round(pauseAfter(chunk) * preset.pauseScale),
      index: i,
    };
  });
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// Estimate spoken duration (seconds) — used for UI hints and chunking.
export function estimateSpeechSeconds(text, rate = 1) {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean).length;
  return words === 0 ? 0 : Math.round((words / (150 * clamp(rate, 0.5, 1.8))) * 600) / 10;
}

// Chunk text for TTS APIs: sentence-aware, each chunk under maxChars.
export function chunkForTts(text, maxChars = 280) {
  const chunks = [];
  let buf = "";
  for (const s of splitSentences(text)) {
    if ((buf + " " + s).trim().length > maxChars && buf) { chunks.push(buf.trim()); buf = s; }
    else buf = buf ? `${buf} ${s}` : s;
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}

// ---------------- Mix quality: loudness, fades, soft limiting ----------------

export function rmsLevel(samples) {
  if (!samples.length) return 0;
  let sum = 0;
  for (const v of samples) sum += v * v;
  return Math.sqrt(sum / samples.length);
}

// Loudness-style normalization: scale so RMS hits targetDb (dBFS),
// with a peak ceiling so it never clips.
export function loudnessNormalize(samples, targetDb = -16, ceiling = 0.95) {
  const out = Float32Array.from(samples);
  const rms = rmsLevel(out);
  if (rms === 0) return out;
  const target = Math.pow(10, targetDb / 20);
  let g = target / rms;
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak * g > ceiling) g = ceiling / peak;
  for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
}

export function applyFades(samples, sampleRate = 44100, fadeInSec = 0.05, fadeOutSec = 0.15) {
  const out = Float32Array.from(samples);
  const fi = Math.min(out.length, Math.round(fadeInSec * sampleRate));
  const fo = Math.min(out.length - fi, Math.round(fadeOutSec * sampleRate));
  for (let i = 0; i < fi; i++) out[i] *= i / fi;
  for (let i = 0; i < fo; i++) out[out.length - 1 - i] *= i / fo;
  return out;
}

export function softClip(samples, drive = 1.2) {
  const out = Float32Array.from(samples);
  const norm = Math.tanh(drive);
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    out[i] = Math.abs(x) >= 1 ? Math.sign(x) : Math.tanh(x * drive) / norm;
  }
  return out;
}

export function concatChannels(buffers) {
  const total = buffers.reduce((a, b) => a + b.length, 0);
  const out = new Float32Array(total);
  let off = 0;
  for (const b of buffers) { out.set(b, off); off += b.length; }
  return out;
}


// ---------------- Advanced studio: voice pick, endpoint, melody, mastering ----------------

// Built-in pronunciation for names/terms browser voices commonly mangle.
// User dictionary always wins over these defaults.
export const BUILTIN_PRONUNCIATION = {
  priyanshu: "pree-yaan-shu", thakur: "thaa-kur", gravion: "gray-vee-on",
  api: "ay-pee-eye", ai: "ay-eye", bpm: "beats per minute", wav: "wave",
  mp3: "em-pee-three", youtube: "you-toob", github: "git-hub",
};
export function mergePronunciation(userDict = {}) {
  return { ...BUILTIN_PRONUNCIATION, ...userDict };
}

// Score browser voices so the best-sounding one is picked automatically:
// language match first, then natural/neural/premium engines, then local.
export function scoreVoice(voice, lang = "en") {
  const name = String(voice?.name ?? "").toLowerCase();
  const vlang = String(voice?.lang ?? "").toLowerCase();
  let score = 0;
  if (vlang.startsWith(lang)) score += 50;
  if (vlang === (lang === "hi" ? "hi-in" : "en-us")) score += 10;
  if (/natural|neural|premium|enhanced|wavenet|studio/.test(name)) score += 30;
  if (/google|microsoft/.test(name)) score += 8;
  if (voice?.localService) score += 4;
  if (/compact|espeak|robot/.test(name)) score -= 25;
  return score;
}
export function rankVoices(voices = [], lang = "en") {
  return [...voices].sort((a, b) => scoreVoice(b, lang) - scoreVoice(a, lang));
}
export function pickBestVoice(voices = [], lang = "en") {
  return rankVoices(voices, lang)[0] ?? null;
}

// Validate a BYO TTS base URL before any key is sent anywhere:
// https anywhere, http only for localhost (self-hosted Kokoro etc.).
export function validateTtsEndpoint(raw) {
  const url = String(raw ?? "").trim().replace(/\/+$/, "");
  if (!url) return { ok: false, error: "Add your AI base URL first." };
  let u;
  try { u = new URL(url); } catch { return { ok: false, error: "Base URL is not a valid URL." }; }
  const local = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) {
    return { ok: false, error: "Use an https:// endpoint (http is allowed only for localhost, e.g. a self-hosted Kokoro server)." };
  }
  if (u.username || u.password) return { ok: false, error: "Remove credentials from the URL; use the API key field." };
  return { ok: true, url: u.origin + u.pathname.replace(/\/+$/, "") };
}

// Swing: delay off-16ths for groove (0 = straight, ~0.12 = laid-back lofi).
export function swingDelaySec(step, bpm = 90, swing = 0) {
  const spb = 60 / clamp(bpm, 40, 220) / 4;
  return step % 2 === 1 ? spb * clamp(swing, 0, 0.5) : 0;
}
export const GENRE_SWING = { lofi: 0.14, trap: 0.05, pop: 0.02, cinematic: 0, barish: 0.08 };

// Seeded pentatonic melody over the chord progression — the topline layer
// that makes a procedural beat feel like a song instead of a loop.
const PENTA = [0, 2, 4, 7, 9];
export function generateMelody({ seed = 1, mood = "chill", key = "C", bars = 4 } = {}) {
  const rand = seededRandom(`${seed}-melody`);
  const root = 48 + (KEY_OFFSETS[key] ?? 0) + 24;
  const minor = mood === "sad" || mood === "cinematic";
  const scale = minor ? [0, 3, 5, 7, 10] : PENTA;
  const prog = PROGRESSIONS[mood] ?? PROGRESSIONS.chill;
  const notes = [];
  let degree = 2;
  for (let bar = 0; bar < bars; bar++) {
    const chordDegree = prog[bar % prog.length];
    for (let s = 0; s < 16; s += 2) {
      if (rand() < 0.38) continue; // rests breathe
      degree = clamp(degree + Math.floor(rand() * 5) - 2, 0, scale.length * 2 - 1);
      const note = root + chordDegree + scale[degree % scale.length] + 12 * Math.floor(degree / scale.length);
      notes.push({ step: bar * 16 + s, note, len: rand() > 0.7 ? 4 : 2, velocity: 0.55 + rand() * 0.45 });
    }
  }
  return notes;
}

// Arrangement dynamics: intro/verse/chorus energy per bar (0..1).
export function arrangementEnergy(bar, bars = 4) {
  if (bars <= 2) return 1;
  if (bar === 0) return 0.55;
  if (bar === bars - 1) return 0.8;
  return bar >= Math.ceil(bars / 2) ? 1 : 0.78;
}

export function removeDcOffset(samples) {
  const out = Float32Array.from(samples);
  if (!out.length) return out;
  let mean = 0; for (const v of out) mean += v; mean /= out.length;
  for (let i = 0; i < out.length; i++) out[i] -= mean;
  return out;
}

// One-pole high-pass: clears rumble/mic handling noise below ~70 Hz.
export function highpass(samples, sampleRate = 44100, cutoffHz = 70) {
  const out = new Float32Array(samples.length);
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const alpha = rc / (rc + 1 / sampleRate);
  let prevIn = 0, prevOut = 0;
  for (let i = 0; i < samples.length; i++) {
    prevOut = alpha * (prevOut + samples[i] - prevIn);
    prevIn = samples[i]; out[i] = prevOut;
  }
  return out;
}

// Mid/side widening for a bigger stereo image (amount 0..1).
export function stereoWiden(left, right, amount = 0.25) {
  const a = clamp(amount, 0, 1);
  const L = new Float32Array(left.length), R = new Float32Array(right.length);
  for (let i = 0; i < left.length; i++) {
    const mid = (left[i] + right[i]) / 2, side = (left[i] - right[i]) / 2;
    L[i] = mid + side * (1 + a); R[i] = mid - side * (1 + a);
  }
  return [L, R];
}

// Lookahead-style peak limiter: gain rides down before peaks, never clips.
export function peakLimit(samples, ceiling = 0.95, lookahead = 128) {
  const out = Float32Array.from(samples);
  let gain = 1;
  for (let i = 0; i < out.length; i++) {
    let peak = 0;
    for (let j = i; j < Math.min(out.length, i + lookahead); j += 8) peak = Math.max(peak, Math.abs(out[j]));
    const target = peak > ceiling ? ceiling / peak : 1;
    gain += (target - gain) * (target < gain ? 0.5 : 0.002); // fast attack, slow release
    out[i] = clamp(out[i] * gain, -ceiling, ceiling);
  }
  return out;
}

export const MASTER_PRESETS = {
  streaming: { targetDb: -14, ceiling: 0.95, widen: 0.2, label: "Streaming (-14 dB)" },
  podcast:   { targetDb: -16, ceiling: 0.95, widen: 0.05, label: "Podcast / voice (-16 dB)" },
  loud:      { targetDb: -11, ceiling: 0.97, widen: 0.3, label: "Loud / social (-11 dB)" },
};

// Full mastering chain on stereo channels: clean -> widen -> loudness -> limit -> fades.
export function masterStereo(channels, { preset = "streaming", sampleRate = 44100 } = {}) {
  const p = MASTER_PRESETS[preset] ?? MASTER_PRESETS.streaming;
  let [l, r] = channels.map((c) => highpass(removeDcOffset(c), sampleRate));
  [l, r] = stereoWiden(l, r, p.widen);
  return [l, r].map((c) => applyFades(peakLimit(loudnessNormalize(c, p.targetDb, p.ceiling), p.ceiling), sampleRate));
}

export function analyzeLoudness(samples) {
  const rms = rmsLevel(samples);
  let peak = 0; for (const v of samples) peak = Math.max(peak, Math.abs(v));
  const db = (x) => (x > 0 ? Math.round(20 * Math.log10(x) * 10) / 10 : -Infinity);
  return { rmsDb: db(rms), peakDb: db(peak), crestDb: peak > 0 && rms > 0 ? Math.round((db(peak) - db(rms)) * 10) / 10 : 0 };
}

// ---------------- Singing layer: structure, melody plan, vibrato ----------------

// Parse [Verse] / [Chorus] style lyric sections. Untagged lyrics are one verse.
export function parseLyricsSections(text) {
  const sections = [];
  let current = { name: "verse", lines: [] };
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    const head = line.match(/^\[([^\]]+)\]$/);
    if (head) {
      if (current.lines.length) sections.push(current);
      current = { name: head[1].trim().toLowerCase().replace(/\s+/g, "-"), lines: [] };
    } else if (line) current.lines.push(line);
  }
  if (current.lines.length) sections.push(current);
  return sections;
}

// Expand verse/chorus lyrics into a full song arrangement plan — the
// intro -> verse -> pre-chorus -> chorus -> verse -> final chorus -> outro
// shape full-song generators use, with per-section energy for dynamics.
export function expandSongStructure(sections = []) {
  const byName = (n) => sections.find((s) => s.name.includes(n));
  const verse = byName("verse") ?? sections[0];
  const chorus = byName("chorus");
  if (!verse) return [];
  if (!chorus) {
    return [
      { name: "intro", bars: 2, energy: 0.45, lines: [] },
      { name: verse.name, bars: 8, energy: 0.85, lines: verse.lines },
      { name: "outro", bars: 2, energy: 0.5, lines: verse.lines.slice(-1) },
    ];
  }
  const pre = byName("pre-chorus") ?? byName("prechorus");
  return [
    { name: "intro", bars: 2, energy: 0.45, lines: [] },
    { name: "verse", bars: 8, energy: 0.78, lines: verse.lines },
    { name: "pre-chorus", bars: 4, energy: 0.88, lines: pre ? pre.lines : verse.lines.slice(-2) },
    { name: "chorus", bars: 8, energy: 1, lines: chorus.lines },
    { name: "verse", bars: 8, energy: 0.82, lines: verse.lines },
    { name: "final-chorus", bars: 8, energy: 1, lines: chorus.lines },
    { name: "outro", bars: 2, energy: 0.5, lines: chorus.lines.slice(-1) },
  ];
}

// Vibrato depth (cents) at a point inside a held note: silent onset,
// smooth ramp-in, then a natural ~5.5 Hz wobble. This is what separates
// a sung line from a pitch-shifted spoken one.
export function vibratoCentsAt(seconds, { rateHz = 5.5, depthCents = 30, onsetSec = 0.18 } = {}) {
  const t = Number(seconds) || 0;
  if (t <= onsetSec) return 0;
  const ramp = Math.min(1, (t - onsetSec) / 0.25);
  return Math.sin(2 * Math.PI * rateHz * (t - onsetSec)) * depthCents * ramp;
}

// Pitch shift that keeps formants near the original voice, so shifted
// vocals stay human instead of turning chipmunk/deep-voice.
export function formantSafePitch(semitones = 0) {
  const st = clamp(Number(semitones) || 0, -7, 7);
  return { semitones: st, ratio: Math.pow(2, st / 12), formantRatio: Math.pow(2, (st * 0.35) / 12) };
}

// Build a singing plan: every lyric line gets a seeded melody contour on
// the song scale, beat timing, breath gaps and vibrato settings, ready to
// drive a BYO singing endpoint (DiffSinger/OpenUTAU-style) or local render.
export function buildSingingPlan(lyrics, { bpm = 95, key = "D", mood = "cinematic", seed = "vocals" } = {}) {
  const sections = parseLyricsSections(lyrics);
  const rand = seededRandom(`${seed}-singing`);
  const root = 60 + (KEY_OFFSETS[key] ?? 0);
  const scale = mood === "sad" || mood === "cinematic" ? [0, 3, 5, 7, 10] : PENTA;
  const plan = [];
  let beat = 0, degree = 2;
  for (const section of sections) {
    const chorus = section.name.includes("chorus");
    for (const line of section.lines) {
      const words = line.split(/\s+/).filter(Boolean);
      const beats = clamp(Math.round(words.length * 0.5 * 2) / 2, 2, 8);
      const notes = words.map((word, i) => {
        degree = clamp(degree + Math.floor(rand() * 5) - 2 + (chorus && i === 0 ? 1 : 0), 0, scale.length * 2 - 1);
        return { word, midi: root + scale[degree % scale.length] + 12 * Math.floor(degree / scale.length), beat: beat + (beats * i) / words.length };
      });
      plan.push({
        section: section.name, line, startBeat: beat, beats,
        startSec: Math.round((beat * 60 / clamp(bpm, 40, 220)) * 1000) / 1000,
        notes,
        vibrato: { rateHz: Math.round((5.2 + rand() * 0.6) * 10) / 10, depthCents: chorus ? 35 : 22, onsetSec: 0.18 },
        pitchContourCents: [-40, -15, 0, chorus ? 20 : 10, 0],
        breathAfterBeats: 0.5,
      });
      beat += beats + 0.5;
    }
  }
  return plan;
}

// Validate a BYO singing endpoint with the same safety rules as TTS,
// and detect DiffSinger/OpenUTAU-style routes from the URL shape.
export function validateSingingEndpoint(raw) {
  const check = validateTtsEndpoint(raw);
  if (!check.ok) return check;
  const u = check.url.toLowerCase();
  const kind = u.includes("gravion") ? "gravion" : u.includes("diffsinger") ? "diffsinger" : u.includes("openutau") || u.includes("utau") ? "openutau" : "openai-compatible";
  return { ...check, kind };
}

// ---------------- Gravion AI music bridge ----------------

// Gravion AI ships a music module (model: gravion-audio) that classifies
// music requests and plans briefs/arrangements. Vocals connects to it by
// building requests in exactly the brief shape that module parses
// (Kind / Duration / Mood / Request), carrying the expanded song
// structure and singing plan alongside for the render side.
export const GRAVION_MUSIC_MODEL = { id: "gravion-audio", module: "music" };

export function buildGravionMusicRequest({ prompt = "", lyrics = "", bpm = 95, key = "D", mood = "cinematic", genre = "cinematic", seed = "vocals", instrumental = false } = {}) {
  const structure = expandSongStructure(parseLyricsSections(lyrics));
  const totalBars = structure.reduce((a, s) => a + s.bars, 0) || 4;
  const durationSec = Math.round(totalBars * 4 * 60 / clamp(bpm, 40, 220));
  const kind = instrumental ? "score" : "track";
  const request = String(prompt).trim() || (instrumental ? "Instrumental track, no vocals" : "Full song with vocals");
  return {
    model: GRAVION_MUSIC_MODEL.id,
    module: GRAVION_MUSIC_MODEL.module,
    kind, bpm, key, mood, genre, seed, instrumental: Boolean(instrumental),
    durationSec,
    brief: `# Music brief\nKind: ${kind}\nDuration: ${durationSec} seconds\nMood: ${mood}\nRequest: ${request}`,
    structure,
    singingPlan: instrumental ? [] : buildSingingPlan(lyrics, { bpm, key, mood, seed }),
    melody: generateMelody({ seed, mood, key, bars: Math.min(totalBars, 16) }),
  };
}

// Parse a Gravion music brief/plan response back into fields.
export function parseGravionMusicResponse(text) {
  const t = String(text ?? "");
  const field = (name) => t.match(new RegExp(`^${name}:\\s*(.+)$`, "mi"))?.[1]?.trim() ?? null;
  const dur = field("Duration")?.match(/(\d+)\s*seconds/);
  return {
    kind: field("Kind"),
    durationSec: dur ? Number(dur[1]) : null,
    mood: field("Mood"),
    request: field("Request"),
    plan: t.match(/^(?:Track|Jingle|Score) plan:.*$/mi)?.[0] ?? null,
  };
}

// Drum-fill steps at section transitions (last bar of a phrase).
export function drumFillSteps(bar, bars = 4) {
  if (bars < 2 || bar !== bars - 1) return [];
  const base = bar * 16;
  return [base + 12, base + 13, base + 14, base + 15];
}

// ---------------- Production layer (v1.5.0) ----------------
// Section-by-section arrangement: which layers play and how hard.
// Energy 0..1 drives drum density, bass weight and pad brightness in renders.
export const SECTION_LAYERS = {
  intro:       { energy: 0.25, layers: ["piano", "strings"] },
  verse:       { energy: 0.5,  layers: ["piano", "strings", "tabla", "bass", "hats"] },
  "pre-chorus":{ energy: 0.7,  layers: ["piano", "strings", "tabla", "bass", "drums", "riser"] },
  chorus:      { energy: 1.0,  layers: ["piano", "strings", "tabla", "dhol", "bass", "drums", "lead", "harmony"] },
  bridge:      { energy: 0.4,  layers: ["piano", "strings", "lead"] },
  "final-chorus": { energy: 1.0, layers: ["piano", "strings", "tabla", "dhol", "bass", "drums", "lead", "harmony", "octave-lead"] },
  outro:       { energy: 0.2,  layers: ["piano", "strings"] },
};
export function sectionArrangement(section = "verse") {
  const key = String(section).toLowerCase().trim().replace(/\s+/g, "-");
  const found = SECTION_LAYERS[key] ?? SECTION_LAYERS.verse;
  return { section: key, energy: found.energy, layers: [...found.layers] };
}

// Sidechain ducking: gain multiplier for bass/pad at time t after a kick hit.
// Fast attack dip, exponential release — keeps 808 and kick from masking.
export function sidechainDuckGain(secondsSinceKick, { depth = 0.45, releaseSec = 0.22 } = {}) {
  if (secondsSinceKick < 0) return 1;
  const d = clamp(depth, 0, 0.9);
  return 1 - d * Math.exp(-secondsSinceKick / Math.max(0.01, releaseSec));
}

// Vocal chain settings per section: doubles, harmony, reverb/delay sends.
// Chorus gets wide doubles + harmony stack; verse stays close and dry-ish.
export function vocalChainSettings(section = "verse") {
  const key = String(section).toLowerCase().trim().replace(/\s+/g, "-");
  if (key.includes("chorus")) return { doubles: 2, detuneCents: 9, harmony: [3, 7], reverbSend: 0.32, delaySend: 0.18, presenceDb: 3 };
  if (key === "pre-chorus") return { doubles: 1, detuneCents: 6, harmony: [7], reverbSend: 0.24, delaySend: 0.1, presenceDb: 2 };
  return { doubles: 1, detuneCents: 5, harmony: [], reverbSend: 0.16, delaySend: 0.06, presenceDb: 1.5 };
}

// Harmony note for a melody note in a minor key: scale-aware third/fifth above.
export function harmonyNote(midi, interval = 3) {
  // Natural minor scale degrees (semitone offsets from tonic D=2 mod 12 handled by caller key).
  const scale = [0, 2, 3, 5, 7, 8, 10];
  const pc = ((midi % 12) + 12) % 12;
  // Find nearest scale degree relative to D minor tonic (pc 2).
  const rel = (pc - 2 + 12) % 12;
  let deg = scale.indexOf(rel);
  if (deg < 0) deg = scale.reduce((best, s, i) => Math.abs(s - rel) < Math.abs(scale[best] - rel) ? i : best, 0);
  const steps = interval === 7 ? 4 : 2; // fifth = 4 scale steps, third = 2
  const targetDeg = deg + steps;
  const octave = Math.floor(targetDeg / 7);
  return midi - rel + scale[targetDeg % 7] + octave * 12 + (rel > scale[deg] ? 0 : 0);
}

// Glue compression: soft-knee gain reduction curve (dB in -> dB out).
export function glueCompressDb(inputDb, { thresholdDb = -14, ratio = 3, kneeDb = 6 } = {}) {
  if (inputDb <= thresholdDb - kneeDb / 2) return inputDb;
  if (inputDb >= thresholdDb + kneeDb / 2) return thresholdDb + (inputDb - thresholdDb) / ratio;
  const x = inputDb - thresholdDb + kneeDb / 2;
  return inputDb - (1 - 1 / ratio) * (x * x) / (2 * kneeDb);
}


// Full-length instrumental plan (v1.6.0): section bars sized to a target
// duration (reference ballads run ~2:15-2:40 at streaming loudness
// about -14 LUFS), with per-section layers from SECTION_LAYERS.
export function buildInstrumentalPlan({ style = "barish", bpm = 82, key = "D", targetSeconds = 150 } = {}) {
  const barSec = 240 / bpm;
  const totalBars = Math.max(16, Math.round(targetSeconds / barSec));
  const shape = [["intro",0.08],["verse",0.22],["pre-chorus",0.12],["chorus",0.22],["verse",0.14],["final-chorus",0.16],["outro",0.06]];
  let used = 0;
  const sections = shape.map(([name, frac], i) => {
    const bars = i === shape.length - 1 ? totalBars - used : Math.max(2, Math.round(totalBars * frac));
    used += bars;
    const arr = sectionArrangement(name);
    return { section: name, bars, startBar: used - bars, energy: arr.energy, layers: arr.layers };
  });
  return { style, bpm, key, totalBars, durationSec: Math.round(totalBars * barSec * 10) / 10,
    loudnessTargetLufs: -14, truePeakDb: -1, sections };
}

// ---------------- Browser UI ----------------
if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const state = { ctx: null, voiceBuffer: null, recorder: null, chunks: [], playing: null, aiUsed: false, pattern: null };
  const pet = $("pet");
  const setPet = (s, msg) => { pet.dataset.state = s; if (msg) $("petMsg").textContent = msg; };

  const audioCtx = () => (state.ctx ??= new (window.AudioContext || window.webkitAudioContext)());

  function refreshGate() {
    const ok = canCloneOrExport({ consent: $("consent").checked, hasText: $("script").value.trim().length > 0 });
    for (const id of ["aiSpeak", "exportWav", "recordExport"]) $(id).disabled = !ok;
  }
  $("consent").addEventListener("change", refreshGate);
  $("script").addEventListener("input", refreshGate);

  // Voices for local preview
  function loadVoices() {
    const sel = $("voiceSel"); sel.innerHTML = "";
    speechSynthesis.getVoices().forEach((v, i) => {
      const o = document.createElement("option"); o.value = i; o.textContent = `${v.name} (${v.lang})`; sel.appendChild(o);
    });
  }
  if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

  // Humanize (de-robotize) controls: the master slider bundles prosody,
  // vibrato, formant and breath settings; sub-controls can then decouple.
  function humanizeAmount() { return Number($("humanize")?.value ?? 55) / 100; }
  function syncHumanizeControls() {
    const s = humanizeSettings(humanizeAmount());
    if ($("humanizeVal")) $("humanizeVal").textContent = `${Math.round(s.amount * 100)}%`;
    if ($("hvVibratoDepth")) $("hvVibratoDepth").value = Math.round(s.vibrato.depthCents);
    if ($("hvBreath")) $("hvBreath").value = Math.round(s.breath.level * 100);
    if ($("hvFormant")) $("hvFormant").value = Math.round(s.formantAmount * 100);
  }
  $("humanize")?.addEventListener("input", syncHumanizeControls);
  syncHumanizeControls();
  // Effective settings: bundle from the slider, overridden by sub-controls.
  function effectiveHumanSettings() {
    const s = humanizeSettings(humanizeAmount());
    return {
      ...s,
      vibrato: { ...s.vibrato, depthCents: Number($("hvVibratoDepth")?.value ?? s.vibrato.depthCents) },
      formantAmount: Number($("hvFormant")?.value ?? s.formantAmount * 100) / 100,
      vowel: $("hvVowel")?.value ?? "warm",
      breathLevel: Number($("hvBreath")?.value ?? s.breath.level * 100) / 100,
    };
  }
  // Route a voice source through vibrato delay -> formant filters -> dest.
  function connectHumanizedVoice(ctx, src, dest, startAt) {
    const s = effectiveHumanSettings();
    const formantIn = createFormantChain(ctx, dest, { vowel: s.vowel, amount: s.formantAmount });
    const vibratoIn = createVibratoDelay(ctx, formantIn, { ...s.vibrato, startAt });
    src.connect(vibratoIn);
    return s;
  }
  function scheduleBufferBreaths(ctx, dest, startAt, durationSec) {
    const s = effectiveHumanSettings();
    const phrases = splitPhrases(normalizeTextForSpeech($("script").value));
    for (const b of breathTimesForBuffer(phrases, durationSec, { settings: s, level: s.breathLevel })) {
      scheduleBreath(ctx, dest, startAt + b.startSec, b);
    }
  }

  let previewTimer = null;
  function stopPreview() {
    speechSynthesis.cancel();
    if (previewTimer) { clearTimeout(previewTimer); previewTimer = null; }
  }
  $("stopBtn")?.addEventListener("click", () => { stopPreview(); setPet("idle", "Preview stopped."); });

  $("previewBtn").addEventListener("click", () => {
    const raw = applyPronunciation($("script").value, mergePronunciation(parsePronunciation($("pron").value)));
    const text = normalizeTextForSpeech(raw);
    if (!text.trim()) return;
    stopPreview();
    const lang = detectLanguage(text);
    const voices = speechSynthesis.getVoices();
    let v = voices[Number($("voiceSel").value)];
    if (lang === "hi" && (!v || !v.lang.toLowerCase().startsWith("hi"))) {
      v = voices.find((x) => x.lang.toLowerCase().startsWith("hi")) || v;
    }
    const preset = EMOTIONS[$("emotion")?.value] ?? EMOTIONS.narrator;
    const hs = effectiveHumanSettings();
    const plan = planHumanDelivery(text, {
      humanize: hs.amount, breathLevel: hs.breathLevel,
      basePitch: Number($("pitch").value) * preset.pitch,
      baseRate: Number($("rate").value) * preset.rate,
    });
    setPet("listening", `Preview playing (${lang === "hi" ? "Hindi" : "English"}, ~${estimateSpeechSeconds(text, Number($("rate").value))}s)…`);
    let i = 0;
    const speakNext = () => {
      if (i >= plan.length) { setPet("done", "Preview done!"); return; }
      const seg = plan[i++];
      if (seg.breathBefore) { // audible inhale between phrases, then speak
        const ctx = audioCtx();
        scheduleBreath(ctx, ctx.destination, ctx.currentTime + 0.02, seg.breathBefore);
        previewTimer = setTimeout(speakNext, seg.breathBefore.durationSec * 1000);
        plan.splice(i, 0, { ...seg, breathBefore: null });
        return;
      }
      const u = new SpeechSynthesisUtterance(seg.text);
      if (v) u.voice = v;
      u.lang = lang === "hi" ? "hi-IN" : "en-US";
      u.pitch = seg.pitch; u.rate = seg.rate;
      u.onend = () => { previewTimer = setTimeout(speakNext, seg.pauseMs); };
      u.onerror = () => { previewTimer = setTimeout(speakNext, seg.pauseMs); };
      speechSynthesis.speak(u);
    };
    speakNext();
  });

  // Record / upload voice
  $("recordBtn").addEventListener("click", async () => {
    if (state.recorder?.state === "recording") { state.recorder.stop(); return; }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.chunks = [];
    state.recorder = new MediaRecorder(stream);
    state.recorder.ondataavailable = (e) => state.chunks.push(e.data);
    state.recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(state.chunks, { type: state.recorder.mimeType });
      state.voiceBuffer = await audioCtx().decodeAudioData(await blob.arrayBuffer());
      $("voiceStatus").textContent = `Recorded voice loaded (${state.voiceBuffer.duration.toFixed(1)}s, ${state.recorder.mimeType}).`;
      setPet("done", "Voice captured!");
      $("recordBtn").textContent = "● Record voice";
    };
    state.recorder.start();
    setPet("recording", "Recording… tap again to stop.");
    $("recordBtn").textContent = "■ Stop recording";
  });

  $("voiceFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    state.voiceBuffer = await audioCtx().decodeAudioData(await f.arrayBuffer());
    $("voiceStatus").textContent = `Uploaded voice loaded (${state.voiceBuffer.duration.toFixed(1)}s).`;
    setPet("done", "Voice sample ready!");
  });

  // Play the loaded (recorded/uploaded/AI) voice through the humanize
  // chain: vibrato delay + formant shaping + breath layer.
  $("humanVoiceBtn")?.addEventListener("click", () => {
    if (!state.voiceBuffer) {
      $("voiceStatus").textContent = "Record, upload or generate a voice first — then Play humanized voice applies vibrato, formant shaping and breaths to it.";
      return;
    }
    const ctx = audioCtx();
    const src = ctx.createBufferSource(); src.buffer = state.voiceBuffer;
    const startAt = ctx.currentTime + 0.05;
    connectHumanizedVoice(ctx, src, ctx.destination, startAt);
    scheduleBufferBreaths(ctx, ctx.destination, startAt, state.voiceBuffer.duration);
    src.start(startAt);
    setPet("listening", `Humanized voice playing (humanize ${Math.round(humanizeAmount() * 100)}%)…`);
  });

  // BYO AI TTS
  $("aiSpeak").addEventListener("click", async () => {
    const check = validateTtsEndpoint($("aiBase").value);
    const key = $("aiKey").value.trim();
    if (!check.ok) { $("voiceStatus").textContent = check.error; return; }
    if (!key) { $("voiceStatus").textContent = "Add your API key in Settings first."; return; }
    const base = check.url;
    setPet("generating", "Asking your AI for studio voice…");
    const text = normalizeTextForSpeech(applyPronunciation($("script").value, mergePronunciation(parsePronunciation($("pron").value))));
    const chunks = chunkForTts(text);
    const fetchChunk = async (chunk) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 60000);
        try {
          const res = await fetch(`${base}/audio/speech`, {
            method: "POST", signal: ctrl.signal,
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
            body: JSON.stringify({ model: $("aiModel").value.trim() || "tts-1", voice: $("aiVoice").value.trim() || "alloy", input: chunk }),
          });
          clearTimeout(timer);
          if (!res.ok) throw new Error(`AI request failed (${res.status})`);
          return await audioCtx().decodeAudioData(await res.arrayBuffer());
        } catch (e) { clearTimeout(timer); if (attempt === 1) throw e; }
      }
    };
    try {
      const buffers = [];
      for (let i = 0; i < chunks.length; i++) {
        $("voiceStatus").textContent = `Generating studio voice… part ${i + 1} of ${chunks.length}`;
        buffers.push(await fetchChunk(chunks[i]));
      }
      const sr = buffers[0].sampleRate;
      const joined = concatChannels(buffers.map((b) => b.getChannelData(0)));
      state.voiceBuffer = audioCtx().createBuffer(1, joined.length, sr);
      state.voiceBuffer.copyToChannel(joined, 0);
      state.aiUsed = true;
      $("voiceStatus").textContent = `AI voice generated (${state.voiceBuffer.duration.toFixed(1)}s, ${chunks.length} part${chunks.length > 1 ? "s" : ""}) and loaded for mixing. This export will be labelled AI-generated.`;
      setPet("done", "AI voice ready!");
    } catch (err) {
      $("voiceStatus").textContent = String(err.message || err);
      setPet("idle", "AI request failed — local mode still works.");
    }
  });

  // Settings persistence (localStorage only)
  for (const id of ["aiBase", "aiKey", "aiModel", "aiVoice", "petName"]) {
    const el = $(id);
    el.value = localStorage.getItem(`vf-${id}`) ?? el.value;
    el.addEventListener("change", () => localStorage.setItem(`vf-${id}`, el.value));
  }
  $("petName").addEventListener("input", (e) => { $("petNameLabel").textContent = e.target.value || "Forge"; });

  // Beat scheduling (works for live + offline contexts)
  function scheduleBeat(ctx, dest, pattern, startAt, opts = {}) {
    const spb = 60 / pattern.bpm / 4; const swing = opts.swing ?? GENRE_SWING[pattern.genre] ?? 0; const at = (step) => startAt + step * spb + swingDelaySec(step, pattern.bpm, swing);
    const noise = (() => { const b = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
    const kick = (t) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(g).connect(dest); o.start(t); o.stop(t + 0.2); };
    const snare = (t) => { const s = ctx.createBufferSource(); s.buffer = noise; const g = ctx.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); s.connect(g).connect(dest); s.start(t); s.stop(t + 0.15); };
    const hat = (t) => { const s = ctx.createBufferSource(); s.buffer = noise; const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 7000; const g = ctx.createGain(); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); s.connect(f).connect(g).connect(dest); s.start(t); s.stop(t + 0.06); };
    const tone = (t, midi, dur, vol, type = "sine") => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = noteToFreq(midi); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05); };
    for (const s of pattern.drums.kick) kick(at(s));
    for (const s of pattern.drums.snare) snare(at(s));
    for (const s of pattern.drums.hat) hat(at(s));
    for (const s of pattern.fills ?? []) snare(at(s));
    for (const b of pattern.bass) tone(at(b.step), b.note, spb * 3, 0.35 * arrangementEnergy(Math.floor(b.step / 16), pattern.bars), "triangle");
    for (const c of pattern.chords) for (const n of c.notes) tone(at(c.step), n, spb * 14, 0.07, "sine");
    for (const a of pattern.arpeggio ?? []) tone(at(a.step), a.note, spb * 2, 0.08 * a.velocity, "sine");
    if (opts.melody !== false) for (const m of generateMelody(pattern)) tone(at(m.step), m.note, spb * m.len, 0.11 * m.velocity * arrangementEnergy(Math.floor(m.step / 16), pattern.bars), "triangle");
    return pattern.totalSteps * spb;
  }

  function currentPattern() {
    return generateBeatPattern({
      seed: $("beatSeed").value || 1, mood: $("mood").value, genre: $("genre").value,
      bpm: Number($("bpm").value), key: $("key").value, bars: 4,
    });
  }

  $("playBeat").addEventListener("click", () => {
    const ctx = audioCtx();
    state.pattern = currentPattern();
    const dur = scheduleBeat(ctx, ctx.destination, state.pattern, ctx.currentTime + 0.05);
    setPet("listening", `Beat playing — ${state.pattern.genre} · ${state.pattern.mood} · ${state.pattern.bpm} BPM`);
    setTimeout(() => setPet("done", "Beat preview done!"), dur * 1000);
  });

  function impulse(ctx, seconds = 1.8) {
    const b = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.5); }
    return b;
  }

  async function renderMix() {
    const pattern = currentPattern();
    const beatDur = pattern.totalSteps * (60 / pattern.bpm / 4);
    const dur = Math.max(beatDur, state.voiceBuffer?.duration ?? 0) + 2;
    const off = new OfflineAudioContext(2, Math.ceil(dur * 44100), 44100);
    const comp = off.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 4;
    comp.connect(off.destination);
    const mk = (gainVal, panVal, reverbVal) => {
      const g = off.createGain(); g.gain.value = gainVal;
      const p = off.createStereoPanner(); p.pan.value = panVal;
      g.connect(p); p.connect(comp);
      if (reverbVal > 0) { const conv = off.createConvolver(); conv.buffer = impulse(off); const wet = off.createGain(); wet.gain.value = reverbVal; g.connect(conv); conv.connect(wet); wet.connect(comp); }
      return g;
    };
    scheduleBeat(off, mk(Number($("beatGain").value), Number($("beatPan").value), 0), pattern, 0.05);
    if (state.voiceBuffer) {
      const src = off.createBufferSource(); src.buffer = state.voiceBuffer;
      const voiceDest = mk(Number($("voiceGain").value), Number($("voicePan").value), Number($("reverb").value));
      // Humanize chain is baked into the export: vibrato + formants + breaths.
      connectHumanizedVoice(off, src, voiceDest, 0.05);
      scheduleBufferBreaths(off, voiceDest, 0.05, state.voiceBuffer.duration);
      src.start(0.05);
    }
    const rendered = await off.startRendering();
    const chans = [rendered.getChannelData(0), rendered.getChannelData(1)];
    // Mastering chain: loudness normalize -> soft limiting -> fades.
    const mastered = masterStereo(chans, { preset: $("masterPreset")?.value ?? "streaming" });
    return encodeWav(mastered, 44100);
  }

  $("exportWav").addEventListener("click", async () => {
    setPet("generating", "Mixing & mastering your WAV…");
    const wav = await renderMix();
    const blob = new Blob([wav], { type: "audio/wav" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = exportFilename($("exportName").value || "vocals-song", state.aiUsed, "wav");
    a.click(); URL.revokeObjectURL(a.href);
    $("mixStatus").textContent = `WAV exported as ${a.download}${state.aiUsed ? " (AI-generated disclosure in filename)" : ""}.`;
    setPet("done", "Song exported!");
  });

  // Browser-format recording (MP4/WebM — labelled honestly by actual mimeType)
  $("recordExport").addEventListener("click", async () => {
    const ctx = audioCtx();
    const dest = ctx.createMediaStreamDestination();
    const canvas = $("viz");
    const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream);
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => {
      const ext = rec.mimeType.includes("mp4") ? "mp4" : "webm";
      const blob = new Blob(chunks, { type: rec.mimeType });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = exportFilename($("exportName").value || "vocals-song", state.aiUsed, ext);
      a.click(); URL.revokeObjectURL(a.href);
      $("mixStatus").textContent = `Recorded export saved as ${a.download} (browser format: ${rec.mimeType}).`;
      setPet("done", "Recording exported!");
    };
    const pattern = currentPattern();
    rec.start();
    setPet("recording", "Recording beat + visuals…");
    const dur = scheduleBeat(ctx, dest, pattern, ctx.currentTime + 0.05);
    scheduleBeat(ctx, ctx.destination, pattern, ctx.currentTime + 0.05);
    setTimeout(() => rec.stop(), dur * 1000 + 300);
  });

  refreshGate();
  setPet("idle", "Hi! I'm your studio pet — let's make a song.");
}
