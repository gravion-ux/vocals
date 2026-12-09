// Forge Synth — an original WebAudio synthesizer plugin for Vocals.
// Created by Priyanshu Kumar Thakur (Gravion).
//
// Pure logic (note math, envelopes, LFO shapes, unison spread, bandlimited
// harmonic tables, preset validation/serialization) is exported for tests.
// The WebAudio engine and browser UI are guarded so importing this module
// in Node has no side effects.
//
// Anti-aliasing: oscillators do not use the browser's naive built-in
// sawtooth/square shapes. Each voice is built from a PeriodicWave whose
// Fourier coefficients are computed here and truncated so the highest
// harmonic stays below Nyquist for that note's fundamental. That is a
// bandlimited-oscillator approach; it is not oversampling, and extreme
// filter resonance / fast pitch modulation can still alias in a browser.

export const SYNTH_WAVEFORMS = ["sine", "triangle", "sawtooth", "square"];
export const FILTER_TYPES = ["lowpass", "highpass", "bandpass", "notch"];
export const LFO_WAVEFORMS = ["sine", "triangle", "square", "sawtooth"];
export const PRESET_STORAGE_KEY = "vocals-forge-synth-presets";
export const SYNTH_KEYBOARD_MAP = {
  a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7,
  y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ";": 16,
};

const clamp = (v, lo, hi) => {
  const n = Number(v);
  return Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : lo));
};
const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
const round = (v, places = 6) => Math.round(v * 10 ** places) / 10 ** places;

/** Frequency of a MIDI note, optionally shifted by detune in cents. */
export function noteFrequency(midi, detuneCents = 0) {
  const m = clamp(midi, 0, 127);
  return 440 * 2 ** ((m - 69) / 12 + clamp(detuneCents, -4800, 4800) / 1200);
}

/** Computer-keyboard key to MIDI note (null when unmapped). */
export function synthKeyboardMidi(key, baseMidi = 60) {
  const offset = SYNTH_KEYBOARD_MAP[String(key ?? "").toLowerCase()];
  return offset === undefined ? null : clamp(baseMidi, 0, 127) + offset;
}

function normalizeEnvelope(env = {}, fallback) {
  const src = env && typeof env === "object" ? env : {};
  return {
    attack: round(clamp(src.attack ?? fallback.attack, 0.001, 4)),
    decay: round(clamp(src.decay ?? fallback.decay, 0.001, 4)),
    sustain: round(clamp(src.sustain ?? fallback.sustain, 0, 1)),
    release: round(clamp(src.release ?? fallback.release, 0.001, 8)),
  };
}

function normalizeOscillator(osc = {}, fallback) {
  const src = osc && typeof osc === "object" ? osc : {};
  return {
    waveform: pick(src.waveform, SYNTH_WAVEFORMS, fallback.waveform),
    octave: Math.round(clamp(src.octave ?? fallback.octave, -2, 2)),
    semitone: Math.round(clamp(src.semitone ?? fallback.semitone, -12, 12)),
    detuneCents: round(clamp(src.detuneCents ?? fallback.detuneCents, -100, 100), 2),
    level: round(clamp(src.level ?? fallback.level, 0, 1)),
  };
}

/** The init patch every other preset is validated against. */
export function defaultSynthPreset() {
  return {
    name: "Init Patch",
    osc1: { waveform: "sawtooth", octave: 0, semitone: 0, detuneCents: 0, level: 0.8 },
    osc2: { waveform: "square", octave: -1, semitone: 0, detuneCents: 7, level: 0.35 },
    unison: { voices: 3, detuneCents: 18, stereoSpread: 0.6 },
    filter: { type: "lowpass", cutoffHz: 3200, resonanceQ: 1.2, envAmountOctaves: 2.2 },
    ampEnv: { attack: 0.01, decay: 0.18, sustain: 0.72, release: 0.35 },
    filterEnv: { attack: 0.005, decay: 0.28, sustain: 0.25, release: 0.3 },
    lfo: { waveform: "sine", rateHz: 5, toFilter: 0.15, toPitch: 0 },
    delay: { timeSeconds: 0.34, feedback: 0.35, mix: 0.18 },
    reverb: { decaySeconds: 2.4, mix: 0.22 },
    masterVolume: 0.8,
  };
}

/**
 * Validate/clamp any object into a complete, safe preset. Unknown fields are
 * dropped; out-of-range numbers are clamped; unknown enum values fall back
 * to the init patch. Never throws for object input.
 */
export function normalizeSynthPreset(input = {}) {
  const base = defaultSynthPreset();
  const src = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const section = (name) => (src[name] && typeof src[name] === "object" ? src[name] : {});
  const unison = section("unison");
  const filter = section("filter");
  const lfo = section("lfo");
  const delay = section("delay");
  const reverb = section("reverb");
  const name = String(src.name ?? base.name).trim().slice(0, 60) || base.name;
  return {
    name,
    osc1: normalizeOscillator(src.osc1, base.osc1),
    osc2: normalizeOscillator(src.osc2, base.osc2),
    unison: {
      voices: Math.round(clamp(unison.voices ?? base.unison.voices, 1, 7)),
      detuneCents: round(clamp(unison.detuneCents ?? base.unison.detuneCents, 0, 100), 2),
      stereoSpread: round(clamp(unison.stereoSpread ?? base.unison.stereoSpread, 0, 1)),
    },
    filter: {
      type: pick(filter.type, FILTER_TYPES, base.filter.type),
      cutoffHz: round(clamp(filter.cutoffHz ?? base.filter.cutoffHz, 40, 16000), 2),
      resonanceQ: round(clamp(filter.resonanceQ ?? base.filter.resonanceQ, 0.1, 24), 3),
      envAmountOctaves: round(clamp(filter.envAmountOctaves ?? base.filter.envAmountOctaves, -4, 6), 3),
    },
    ampEnv: normalizeEnvelope(src.ampEnv, base.ampEnv),
    filterEnv: normalizeEnvelope(src.filterEnv, base.filterEnv),
    lfo: {
      waveform: pick(lfo.waveform, LFO_WAVEFORMS, base.lfo.waveform),
      rateHz: round(clamp(lfo.rateHz ?? base.lfo.rateHz, 0.01, 30), 4),
      toFilter: round(clamp(lfo.toFilter ?? base.lfo.toFilter, 0, 1)),
      toPitch: round(clamp(lfo.toPitch ?? base.lfo.toPitch, 0, 1)),
    },
    delay: {
      timeSeconds: round(clamp(delay.timeSeconds ?? base.delay.timeSeconds, 0.01, 2), 4),
      feedback: round(clamp(delay.feedback ?? base.delay.feedback, 0, 0.9)),
      mix: round(clamp(delay.mix ?? base.delay.mix, 0, 1)),
    },
    reverb: {
      decaySeconds: round(clamp(reverb.decaySeconds ?? base.reverb.decaySeconds, 0.1, 8), 3),
      mix: round(clamp(reverb.mix ?? base.reverb.mix, 0, 1)),
    },
    masterVolume: round(clamp(src.masterVolume ?? base.masterVolume, 0, 1)),
  };
}

export function serializeSynthPreset(preset) {
  return JSON.stringify(normalizeSynthPreset(preset), null, 2);
}

/** Parse a preset from JSON text or an object. Throws on malformed JSON. */
export function deserializeSynthPreset(text) {
  const raw = typeof text === "string" ? JSON.parse(text) : text;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("preset must be a JSON object");
  }
  return normalizeSynthPreset(raw);
}

/** Insert or replace (by case-insensitive name) a preset in a bank. */
export function upsertSynthPreset(bank, preset) {
  const clean = normalizeSynthPreset(preset);
  const list = Array.isArray(bank) ? bank.map((p) => normalizeSynthPreset(p)) : [];
  const i = list.findIndex((p) => p.name.toLowerCase() === clean.name.toLowerCase());
  if (i >= 0) list[i] = clean; else list.push(clean);
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

export function removeSynthPreset(bank, name) {
  const target = String(name ?? "").toLowerCase();
  return (Array.isArray(bank) ? bank : [])
    .map((p) => normalizeSynthPreset(p))
    .filter((p) => p.name.toLowerCase() !== target);
}

/** Parse a stored preset bank; corrupt storage yields an empty bank. */
export function parseSynthPresetBank(text) {
  try {
    const raw = typeof text === "string" ? JSON.parse(text) : text;
    if (!Array.isArray(raw)) return [];
    return raw.reduce((bank, p) => upsertSynthPreset(bank, p), []);
  } catch {
    return [];
  }
}

/** Factory presets, authored for this plugin. */
export function factorySynthPresets() {
  const make = (name, patch) => normalizeSynthPreset({ ...defaultSynthPreset(), ...patch, name });
  return [
    make("Init Patch", {}),
    make("Warm Pad", {
      osc1: { waveform: "triangle", octave: 0, semitone: 0, detuneCents: -6, level: 0.7 },
      osc2: { waveform: "sawtooth", octave: 0, semitone: 0, detuneCents: 8, level: 0.4 },
      unison: { voices: 5, detuneCents: 24, stereoSpread: 0.85 },
      filter: { type: "lowpass", cutoffHz: 1400, resonanceQ: 0.7, envAmountOctaves: 1.1 },
      ampEnv: { attack: 0.6, decay: 0.8, sustain: 0.8, release: 1.6 },
      filterEnv: { attack: 0.8, decay: 1.2, sustain: 0.4, release: 1.2 },
      lfo: { waveform: "sine", rateHz: 0.4, toFilter: 0.25, toPitch: 0.02 },
      delay: { timeSeconds: 0.45, feedback: 0.3, mix: 0.15 },
      reverb: { decaySeconds: 4.5, mix: 0.45 },
    }),
    make("Bright Lead", {
      osc1: { waveform: "sawtooth", octave: 0, semitone: 0, detuneCents: 0, level: 0.85 },
      osc2: { waveform: "square", octave: 0, semitone: 0, detuneCents: 5, level: 0.3 },
      unison: { voices: 3, detuneCents: 12, stereoSpread: 0.4 },
      filter: { type: "lowpass", cutoffHz: 5200, resonanceQ: 2.5, envAmountOctaves: 1.6 },
      ampEnv: { attack: 0.008, decay: 0.22, sustain: 0.75, release: 0.3 },
      lfo: { waveform: "sine", rateHz: 5.5, toFilter: 0.1, toPitch: 0.18 },
      delay: { timeSeconds: 0.28, feedback: 0.4, mix: 0.25 },
      reverb: { decaySeconds: 2, mix: 0.2 },
    }),
    make("Deep Bass", {
      osc1: { waveform: "sawtooth", octave: -1, semitone: 0, detuneCents: 0, level: 0.9 },
      osc2: { waveform: "sine", octave: -1, semitone: 0, detuneCents: 0, level: 0.7 },
      unison: { voices: 1, detuneCents: 0, stereoSpread: 0 },
      filter: { type: "lowpass", cutoffHz: 700, resonanceQ: 6, envAmountOctaves: 2.8 },
      ampEnv: { attack: 0.004, decay: 0.3, sustain: 0.55, release: 0.18 },
      filterEnv: { attack: 0.003, decay: 0.22, sustain: 0.1, release: 0.15 },
      lfo: { waveform: "sine", rateHz: 2, toFilter: 0.05, toPitch: 0 },
      delay: { timeSeconds: 0.2, feedback: 0.15, mix: 0.04 },
      reverb: { decaySeconds: 1.2, mix: 0.06 },
    }),
    make("Glass Pluck", {
      osc1: { waveform: "triangle", octave: 1, semitone: 0, detuneCents: 0, level: 0.8 },
      osc2: { waveform: "sine", octave: 2, semitone: 0, detuneCents: 3, level: 0.35 },
      unison: { voices: 2, detuneCents: 6, stereoSpread: 0.5 },
      filter: { type: "lowpass", cutoffHz: 4200, resonanceQ: 1, envAmountOctaves: 2 },
      ampEnv: { attack: 0.002, decay: 0.9, sustain: 0.05, release: 0.8 },
      filterEnv: { attack: 0.002, decay: 0.5, sustain: 0.05, release: 0.5 },
      lfo: { waveform: "triangle", rateHz: 6, toFilter: 0.08, toPitch: 0.05 },
      delay: { timeSeconds: 0.38, feedback: 0.45, mix: 0.3 },
      reverb: { decaySeconds: 3.2, mix: 0.35 },
    }),
    make("Wobble Keys", {
      osc1: { waveform: "square", octave: 0, semitone: 0, detuneCents: -4, level: 0.6 },
      osc2: { waveform: "triangle", octave: 0, semitone: 0, detuneCents: 4, level: 0.55 },
      unison: { voices: 3, detuneCents: 10, stereoSpread: 0.55 },
      filter: { type: "bandpass", cutoffHz: 1100, resonanceQ: 4, envAmountOctaves: 1.4 },
      ampEnv: { attack: 0.02, decay: 0.4, sustain: 0.65, release: 0.5 },
      lfo: { waveform: "triangle", rateHz: 3.2, toFilter: 0.65, toPitch: 0.04 },
      delay: { timeSeconds: 0.3, feedback: 0.35, mix: 0.2 },
      reverb: { decaySeconds: 2.2, mix: 0.25 },
    }),
  ];
}

/**
 * ADSR value at time t (seconds from note-on). When gateSeconds is given,
 * release starts at that moment from whatever level the envelope had
 * reached; without it the envelope holds at sustain indefinitely.
 */
export function envelopeValueAt(env, t, gateSeconds = Infinity) {
  const e = normalizeEnvelope(env, defaultSynthPreset().ampEnv);
  const time = Math.max(0, Number(t) || 0);
  const gate = Number.isFinite(gateSeconds) ? Math.max(0, gateSeconds) : Infinity;
  const held = (x) => {
    if (x < e.attack) return x / e.attack;
    if (x < e.attack + e.decay) {
      return 1 - (1 - e.sustain) * ((x - e.attack) / e.decay);
    }
    return e.sustain;
  };
  if (time <= gate) return clamp(held(time), 0, 1);
  const from = held(gate);
  const intoRelease = time - gate;
  if (intoRelease >= e.release) return 0;
  const value = clamp(from * (1 - intoRelease / e.release), 0, 1);
  return value < 1e-12 ? 0 : value; // snap float dust at the release tail
}

/** LFO shape value in [-1, 1] at a phase in cycles. */
export function lfoValueAt(waveform, phaseCycles) {
  const phase = ((Number(phaseCycles) || 0) % 1 + 1) % 1;
  switch (pick(waveform, LFO_WAVEFORMS, "sine")) {
    case "triangle": return phase < 0.5 ? phase * 4 - 1 : 3 - phase * 4;
    case "square": return phase < 0.5 ? 1 : -1;
    case "sawtooth": return phase * 2 - 1;
    default: return Math.sin(phase * Math.PI * 2);
  }
}

/** Symmetric unison detune offsets in cents, centred on 0. */
export function unisonDetunes(voices, spreadCents) {
  const count = Math.round(clamp(voices, 1, 7));
  const spread = clamp(spreadCents, 0, 100);
  if (count === 1) return [0];
  return Array.from({ length: count }, (_, i) => round(-spread + (2 * spread * i) / (count - 1), 4));
}

/** Symmetric unison stereo positions in [-spread, spread]. */
export function unisonPans(voices, stereoSpread) {
  const count = Math.round(clamp(voices, 1, 7));
  const spread = clamp(stereoSpread, 0, 1);
  if (count === 1) return [0];
  return Array.from({ length: count }, (_, i) => round(-spread + (2 * spread * i) / (count - 1), 4));
}

/** Filter cutoff after applying the filter envelope (in octaves). */
export function modulatedCutoffHz(filter, envelopeValue, sampleRate = 48000) {
  const f = normalizeSynthPreset({ filter }).filter;
  const nyquistCap = Math.max(80, (Number(sampleRate) || 48000) / 2 - 100);
  return clamp(f.cutoffHz * 2 ** (f.envAmountOctaves * clamp(envelopeValue, 0, 1)), 30, nyquistCap);
}

/** Highest harmonic number that stays safely below Nyquist. */
export function maxHarmonic(frequencyHz, sampleRate = 48000, cap = 256) {
  const freq = Math.max(1, Number(frequencyHz) || 1);
  const sr = Math.max(8000, Number(sampleRate) || 48000);
  return Math.max(1, Math.min(Math.round(cap), Math.floor((sr / 2 - 100) / freq)));
}

/**
 * Bandlimited Fourier coefficients for a waveform at a given fundamental.
 * Returns PeriodicWave-ready { real, imag, harmonics } where real holds
 * cosine terms and imag holds sine terms (index = harmonic number).
 */
export function harmonicCoefficients(waveform, frequencyHz, sampleRate = 48000) {
  const wave = pick(waveform, SYNTH_WAVEFORMS, "sine");
  const harmonics = wave === "sine" ? 1 : maxHarmonic(frequencyHz, sampleRate);
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  for (let n = 1; n <= harmonics; n++) {
    if (wave === "sine") {
      imag[n] = 1;
    } else if (wave === "sawtooth") {
      imag[n] = ((n % 2 === 1 ? 1 : -1) * 2) / (Math.PI * n);
    } else if (wave === "square") {
      imag[n] = n % 2 === 1 ? 4 / (Math.PI * n) : 0;
    } else if (wave === "triangle" && n % 2 === 1) {
      const k = (n - 1) / 2;
      imag[n] = ((k % 2 === 0 ? 1 : -1) * 8) / (Math.PI ** 2 * n * n);
    }
  }
  return { real, imag, harmonics };
}

// ---------------------------------------------------------------------------
// WebAudio engine
// ---------------------------------------------------------------------------

export class ForgeSynth {
  constructor(audioContext = null, destination = null) {
    this.ctx = audioContext;
    this.destination = destination;
    this.preset = defaultSynthPreset();
    this.voices = new Map(); // midi -> voice record
    this.nodes = null;
    this.waveCache = new Map();
  }

  /** Create/resume the context. Must be called from a user gesture. */
  ensureContext() {
    if (!this.ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) throw new Error("WebAudio is not available in this browser");
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    if (!this.nodes) this.#buildGraph();
    return this.ctx;
  }

  #buildGraph() {
    const ctx = this.ctx;
    const master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.ratio.value = 12;
    master.connect(limiter);
    limiter.connect(this.destination || ctx.destination);

    const bus = ctx.createGain(); // dry voice sum
    bus.connect(master);

    const delay = ctx.createDelay(2);
    const delayFeedback = ctx.createGain();
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = "lowpass";
    delayFilter.frequency.value = 4200;
    const delaySend = ctx.createGain();
    const delayReturn = ctx.createGain();
    bus.connect(delaySend);
    delaySend.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delay);
    delayFilter.connect(delayReturn);
    delayReturn.connect(master);

    const reverb = ctx.createConvolver();
    const reverbSend = ctx.createGain();
    const reverbReturn = ctx.createGain();
    bus.connect(reverbSend);
    reverbSend.connect(reverb);
    reverb.connect(reverbReturn);
    reverbReturn.connect(master);

    this.nodes = { master, bus, delay, delayFeedback, delaySend, delayReturn, reverb, reverbSend, reverbReturn };
    this.#applyFx();
  }

  #impulseResponse(decaySeconds) {
    const ctx = this.ctx;
    const length = Math.max(1, Math.floor(ctx.sampleRate * decaySeconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    // Deterministic decaying noise (own LCG) so the room is stable per decay.
    let seed = 22222;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296 * 2 - 1;
    };
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = next() * (1 - i / length) ** 2.2;
      }
    }
    return buffer;
  }

  #applyFx() {
    if (!this.nodes) return;
    const p = this.preset;
    const t = this.ctx.currentTime;
    const smooth = (param, value) => param.setTargetAtTime(value, t, 0.03);
    smooth(this.nodes.master.gain, p.masterVolume * 0.9);
    smooth(this.nodes.delay.delayTime, p.delay.timeSeconds);
    smooth(this.nodes.delayFeedback.gain, p.delay.feedback);
    smooth(this.nodes.delaySend.gain, p.delay.mix);
    smooth(this.nodes.delayReturn.gain, 0.9);
    smooth(this.nodes.reverbSend.gain, p.reverb.mix);
    smooth(this.nodes.reverbReturn.gain, 0.9);
    if (this.nodes.reverbDecay !== p.reverb.decaySeconds) {
      this.nodes.reverb.buffer = this.#impulseResponse(p.reverb.decaySeconds);
      this.nodes.reverbDecay = p.reverb.decaySeconds;
    }
  }

  setPreset(preset) {
    this.preset = normalizeSynthPreset(preset);
    this.#applyFx();
    return this.preset;
  }

  getPreset() {
    return normalizeSynthPreset(this.preset);
  }

  #periodicWave(waveform, frequencyHz) {
    // Cache per waveform + octave band: the harmonic cap only needs to be
    // conservative for the highest note in the band.
    const band = Math.ceil(Math.log2(Math.max(20, frequencyHz) / 20));
    const key = `${waveform}:${band}:${this.ctx.sampleRate}`;
    if (!this.waveCache.has(key)) {
      const bandTopHz = 20 * 2 ** band;
      const { real, imag } = harmonicCoefficients(waveform, bandTopHz, this.ctx.sampleRate);
      this.waveCache.set(key, this.ctx.createPeriodicWave(real, imag, { disableNormalization: false }));
    }
    return this.waveCache.get(key);
  }

  noteOn(midi, velocity = 0.85) {
    const ctx = this.ensureContext();
    const note = Math.round(clamp(midi, 0, 127));
    this.noteOff(note, true);
    const p = this.preset;
    const now = ctx.currentTime;
    const vel = clamp(velocity, 0.05, 1);

    const filter = ctx.createBiquadFilter();
    filter.type = p.filter.type;
    filter.Q.value = p.filter.resonanceQ;
    const amp = ctx.createGain();
    amp.gain.value = 0;
    filter.connect(amp);
    amp.connect(this.nodes.bus);

    // Filter envelope: base cutoff swept by envAmountOctaves.
    const fEnv = p.filterEnv;
    const cutoffAt = (v) => modulatedCutoffHz(p.filter, v, ctx.sampleRate);
    filter.frequency.setValueAtTime(Math.max(30, cutoffAt(0)), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, cutoffAt(1)), now + fEnv.attack);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(30, cutoffAt(fEnv.sustain)), now + fEnv.attack + fEnv.decay);

    // Amp envelope.
    const aEnv = p.ampEnv;
    amp.gain.setValueAtTime(0, now);
    amp.gain.linearRampToValueAtTime(vel, now + aEnv.attack);
    amp.gain.linearRampToValueAtTime(vel * aEnv.sustain, now + aEnv.attack + aEnv.decay);

    // LFO routed to filter cutoff (cents) and oscillator pitch (cents).
    const lfo = ctx.createOscillator();
    lfo.type = p.lfo.waveform;
    lfo.frequency.value = p.lfo.rateHz;
    const lfoToFilter = ctx.createGain();
    lfoToFilter.gain.value = p.lfo.toFilter * 2400;
    lfo.connect(lfoToFilter);
    lfoToFilter.connect(filter.detune);
    const lfoToPitch = ctx.createGain();
    lfoToPitch.gain.value = p.lfo.toPitch * 100;
    lfo.connect(lfoToPitch);
    lfo.start(now);

    const detunes = unisonDetunes(p.unison.voices, p.unison.detuneCents);
    const pans = unisonPans(p.unison.voices, p.unison.stereoSpread);
    const oscillators = [];
    for (const oscPreset of [p.osc1, p.osc2]) {
      if (oscPreset.level <= 0) continue;
      const oscMidi = note + oscPreset.octave * 12 + oscPreset.semitone;
      const freq = noteFrequency(oscMidi);
      const voiceGain = oscPreset.level / Math.sqrt(detunes.length);
      detunes.forEach((spreadCents, i) => {
        const osc = ctx.createOscillator();
        osc.setPeriodicWave(this.#periodicWave(oscPreset.waveform, freq));
        osc.frequency.value = freq;
        osc.detune.value = oscPreset.detuneCents + spreadCents;
        lfoToPitch.connect(osc.detune);
        const gain = ctx.createGain();
        gain.gain.value = voiceGain * 0.5;
        osc.connect(gain);
        if (ctx.createStereoPanner) {
          const pan = ctx.createStereoPanner();
          pan.pan.value = pans[i];
          gain.connect(pan);
          pan.connect(filter);
        } else {
          gain.connect(filter);
        }
        osc.start(now);
        oscillators.push(osc);
      });
    }

    this.voices.set(note, { oscillators, lfo, filter, amp, startedAt: now, velocity: vel, preset: p });
    return note;
  }

  noteOff(midi, immediate = false) {
    const note = Math.round(clamp(midi, 0, 127));
    const voice = this.voices.get(note);
    if (!voice || !this.ctx) return false;
    this.voices.delete(note);
    const now = this.ctx.currentTime;
    const preset = voice.preset || this.preset;
    const release = immediate ? 0.03 : preset.ampEnv.release;
    const elapsed = now - voice.startedAt;
    const level = voice.velocity * envelopeValueAt(preset.ampEnv, elapsed);
    voice.amp.gain.cancelScheduledValues(now);
    voice.amp.gain.setValueAtTime(Math.max(0.0001, level), now);
    voice.amp.gain.exponentialRampToValueAtTime(0.0001, now + release);
    // Filter envelope releases back to the base cutoff over its own time.
    const filterRelease = immediate ? 0.03 : preset.filterEnv.release;
    const cutoffNow = modulatedCutoffHz(preset.filter, envelopeValueAt(preset.filterEnv, elapsed), this.ctx.sampleRate);
    voice.filter.frequency.cancelScheduledValues(now);
    voice.filter.frequency.setValueAtTime(Math.max(30, cutoffNow), now);
    voice.filter.frequency.exponentialRampToValueAtTime(
      Math.max(30, modulatedCutoffHz(preset.filter, 0, this.ctx.sampleRate)), now + filterRelease);
    const stopAt = now + Math.max(release, filterRelease) + 0.05;
    for (const osc of voice.oscillators) { try { osc.stop(stopAt); } catch { /* already stopped */ } }
    try { voice.lfo.stop(stopAt); } catch { /* already stopped */ }
    const cleanup = () => {
      try { voice.amp.disconnect(); voice.filter.disconnect(); } catch { /* noop */ }
    };
    if (voice.oscillators[0]) voice.oscillators[0].onended = cleanup;
    else cleanup();
    return true;
  }

  allNotesOff() {
    for (const midi of [...this.voices.keys()]) this.noteOff(midi, true);
  }

  get activeNotes() {
    return [...this.voices.keys()].sort((a, b) => a - b);
  }
}

// ---------------------------------------------------------------------------
// Browser UI (guarded; not run under Node tests)
// ---------------------------------------------------------------------------

if (typeof document !== "undefined" && document.getElementById("synth")) {
  const $ = (id) => document.getElementById(id);
  const synth = new ForgeSynth();
  let baseMidi = 60;
  let userPresets = parseSynthPresetBank(localStorage.getItem(PRESET_STORAGE_KEY) || "[]");
  const status = (msg) => { $("synthStatus").textContent = msg; };

  // [elementId, preset path, parser]
  const CONTROLS = [
    ["synOsc1Wave", "osc1.waveform", String], ["synOsc1Octave", "osc1.octave", Number],
    ["synOsc1Semi", "osc1.semitone", Number], ["synOsc1Detune", "osc1.detuneCents", Number],
    ["synOsc1Level", "osc1.level", Number],
    ["synOsc2Wave", "osc2.waveform", String], ["synOsc2Octave", "osc2.octave", Number],
    ["synOsc2Semi", "osc2.semitone", Number], ["synOsc2Detune", "osc2.detuneCents", Number],
    ["synOsc2Level", "osc2.level", Number],
    ["synUnisonVoices", "unison.voices", Number], ["synUnisonDetune", "unison.detuneCents", Number],
    ["synUnisonSpread", "unison.stereoSpread", Number],
    ["synFilterType", "filter.type", String], ["synCutoff", "filter.cutoffHz", Number],
    ["synResonance", "filter.resonanceQ", Number], ["synFilterEnvAmt", "filter.envAmountOctaves", Number],
    ["synAmpA", "ampEnv.attack", Number], ["synAmpD", "ampEnv.decay", Number],
    ["synAmpS", "ampEnv.sustain", Number], ["synAmpR", "ampEnv.release", Number],
    ["synFiltA", "filterEnv.attack", Number], ["synFiltD", "filterEnv.decay", Number],
    ["synFiltS", "filterEnv.sustain", Number], ["synFiltR", "filterEnv.release", Number],
    ["synLfoWave", "lfo.waveform", String], ["synLfoRate", "lfo.rateHz", Number],
    ["synLfoFilter", "lfo.toFilter", Number], ["synLfoPitch", "lfo.toPitch", Number],
    ["synDelayTime", "delay.timeSeconds", Number], ["synDelayFb", "delay.feedback", Number],
    ["synDelayMix", "delay.mix", Number],
    ["synReverbDecay", "reverb.decaySeconds", Number], ["synReverbMix", "reverb.mix", Number],
    ["synMaster", "masterVolume", Number],
  ];
  const getPath = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);
  const setPath = (obj, path, value) => {
    const keys = path.split(".");
    let target = obj;
    for (const k of keys.slice(0, -1)) target = target[k];
    target[keys.at(-1)] = value;
  };

  function readControls() {
    const preset = synth.getPreset();
    preset.name = $("synPresetName").value.trim() || preset.name;
    for (const [id, path, parse] of CONTROLS) setPath(preset, path, parse($(id).value));
    return synth.setPreset(preset);
  }
  function writeControls(preset) {
    const p = synth.setPreset(preset);
    $("synPresetName").value = p.name;
    for (const [id, path] of CONTROLS) $(id).value = getPath(p, path);
  }
  function refreshPresetList(selectedName = "") {
    const select = $("synPresetSel");
    select.replaceChildren();
    for (const [label, list] of [["Factory", factorySynthPresets()], ["My presets", userPresets]]) {
      if (!list.length) continue;
      const group = document.createElement("optgroup");
      group.label = label;
      for (const preset of list) {
        const option = document.createElement("option");
        option.value = `${label}:${preset.name}`;
        option.textContent = preset.name;
        group.append(option);
      }
      select.append(group);
    }
    if (selectedName) {
      const match = [...select.options].find((o) => o.textContent === selectedName);
      if (match) select.value = match.value;
    }
  }
  const persistPresets = () => localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(userPresets));

  for (const [id] of CONTROLS) $(id).addEventListener("input", () => readControls());
  $("synPresetName").addEventListener("input", () => readControls());

  $("synPresetSel").addEventListener("change", (e) => {
    const [label, ...rest] = e.target.value.split(":");
    const name = rest.join(":");
    const list = label === "Factory" ? factorySynthPresets() : userPresets;
    const preset = list.find((p) => p.name === name);
    if (preset) { writeControls(preset); status(`Loaded preset “${preset.name}”. Play with keys A–L or the on-screen keyboard.`); }
  });
  $("synSavePreset").addEventListener("click", () => {
    const preset = readControls();
    userPresets = upsertSynthPreset(userPresets, preset);
    persistPresets();
    refreshPresetList(preset.name);
    status(`Saved preset “${preset.name}” in this browser.`);
  });
  $("synDeletePreset").addEventListener("click", () => {
    const name = $("synPresetName").value.trim();
    const before = userPresets.length;
    userPresets = removeSynthPreset(userPresets, name);
    persistPresets();
    refreshPresetList();
    status(userPresets.length < before ? `Deleted preset “${name}”.` : `No saved preset named “${name}” (factory presets cannot be deleted).`);
  });
  $("synExportPreset").addEventListener("click", () => {
    const preset = readControls();
    const blob = new Blob([serializeSynthPreset(preset)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${preset.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.forge-synth.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    status(`Exported preset “${preset.name}” as JSON.`);
  });
  $("synImportPreset").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const preset = deserializeSynthPreset(await file.text());
      writeControls(preset);
      userPresets = upsertSynthPreset(userPresets, preset);
      persistPresets();
      refreshPresetList(preset.name);
      status(`Imported and saved preset “${preset.name}”.`);
    } catch {
      status("That file is not a valid Forge Synth preset JSON.");
    }
    e.target.value = "";
  });
  $("synPanic").addEventListener("click", () => { synth.allNotesOff(); status("All notes stopped."); });
  $("synOctaveDown").addEventListener("click", () => { baseMidi = Math.max(24, baseMidi - 12); renderKeyboard(); });
  $("synOctaveUp").addEventListener("click", () => { baseMidi = Math.min(96, baseMidi + 12); renderKeyboard(); });

  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  function renderKeyboard() {
    $("synOctaveLabel").textContent = `Base note ${NOTE_NAMES[baseMidi % 12]}${Math.floor(baseMidi / 12) - 1} · Z/X shifts octave`;
    const keyboard = $("synKeyboard");
    keyboard.replaceChildren();
    for (let offset = 0; offset <= 16; offset++) {
      const midi = baseMidi + offset;
      const key = document.createElement("button");
      key.type = "button";
      key.className = `synth-key${[1, 3, 6, 8, 10].includes(midi % 12) ? " black" : ""}`;
      key.textContent = NOTE_NAMES[midi % 12];
      key.setAttribute("aria-label", `Play ${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`);
      const on = (e) => { e.preventDefault(); key.classList.add("on"); synth.noteOn(midi); };
      const off = () => { key.classList.remove("on"); synth.noteOff(midi); };
      key.addEventListener("pointerdown", on);
      key.addEventListener("pointerup", off);
      key.addEventListener("pointerleave", off);
      key.addEventListener("pointercancel", off);
      keyboard.append(key);
    }
  }

  const heldKeys = new Map();
  document.addEventListener("keydown", (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!$("synKeyboardEnabled").checked) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key.toLowerCase() === "z") { baseMidi = Math.max(24, baseMidi - 12); renderKeyboard(); return; }
    if (e.key.toLowerCase() === "x") { baseMidi = Math.min(96, baseMidi + 12); renderKeyboard(); return; }
    const midi = synthKeyboardMidi(e.key, baseMidi);
    if (midi === null) return;
    heldKeys.set(e.key.toLowerCase(), midi);
    synth.noteOn(midi);
  });
  document.addEventListener("keyup", (e) => {
    const midi = heldKeys.get(e.key.toLowerCase());
    if (midi !== undefined) { synth.noteOff(midi); heldKeys.delete(e.key.toLowerCase()); }
  });

  writeControls(factorySynthPresets()[0]);
  refreshPresetList("Init Patch");
  renderKeyboard();
}
