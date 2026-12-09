import test from "node:test";
import assert from "node:assert/strict";
import {
  noteFrequency, synthKeyboardMidi, envelopeValueAt, lfoValueAt,
  unisonDetunes, unisonPans, modulatedCutoffHz, maxHarmonic,
  harmonicCoefficients, defaultSynthPreset, normalizeSynthPreset,
  serializeSynthPreset, deserializeSynthPreset, upsertSynthPreset,
  removeSynthPreset, parseSynthPresetBank, factorySynthPresets,
} from "../synth.js";

test("note frequency: A4 = 440, octaves double, detune shifts in cents", () => {
  assert.equal(noteFrequency(69), 440);
  assert.equal(noteFrequency(81), 880);
  assert.equal(noteFrequency(57), 220);
  assert.ok(Math.abs(noteFrequency(69, 100) - 440 * 2 ** (1 / 12)) < 1e-9);
  assert.ok(Math.abs(noteFrequency(60) - 261.6256) < 0.001);
  assert.equal(noteFrequency(999), noteFrequency(127)); // clamped
});

test("synth keyboard map covers white and black keys, rejects others", () => {
  assert.equal(synthKeyboardMidi("a"), 60);
  assert.equal(synthKeyboardMidi("W"), 61);
  assert.equal(synthKeyboardMidi("k"), 72);
  assert.equal(synthKeyboardMidi("a", 48), 48);
  assert.equal(synthKeyboardMidi("q"), null);
  assert.equal(synthKeyboardMidi(""), null);
});

test("amp envelope: attack, decay to sustain, hold, release to zero", () => {
  const env = { attack: 0.1, decay: 0.2, sustain: 0.5, release: 0.4 };
  assert.equal(envelopeValueAt(env, 0), 0);
  assert.ok(Math.abs(envelopeValueAt(env, 0.05) - 0.5) < 1e-9);
  assert.equal(envelopeValueAt(env, 0.1), 1);
  assert.ok(Math.abs(envelopeValueAt(env, 0.2) - 0.75) < 1e-9);
  assert.equal(envelopeValueAt(env, 0.3), 0.5);
  assert.equal(envelopeValueAt(env, 10), 0.5); // holds without a gate
  // Gate ends at 1s (sustain 0.5); release halves by 1.2s, ends at 1.4s.
  assert.ok(Math.abs(envelopeValueAt(env, 1.2, 1) - 0.25) < 1e-9);
  assert.equal(envelopeValueAt(env, 1.4, 1), 0);
  assert.equal(envelopeValueAt(env, 5, 1), 0);
  // Release during attack starts from the partial level reached.
  assert.ok(Math.abs(envelopeValueAt(env, 0.05, 0.05) - 0.5) < 1e-9);
  assert.ok(Math.abs(envelopeValueAt(env, 0.25, 0.05) - 0.25) < 1e-9);
});

test("LFO shapes stay in [-1, 1] and hit known phase points", () => {
  assert.equal(lfoValueAt("sine", 0), 0);
  assert.ok(Math.abs(lfoValueAt("sine", 0.25) - 1) < 1e-12);
  assert.equal(lfoValueAt("triangle", 0), -1);
  assert.equal(lfoValueAt("triangle", 0.25), 0);
  assert.equal(lfoValueAt("triangle", 0.5), 1);
  assert.equal(lfoValueAt("square", 0.25), 1);
  assert.equal(lfoValueAt("square", 0.75), -1);
  assert.equal(lfoValueAt("sawtooth", 0), -1);
  assert.ok(Math.abs(lfoValueAt("sawtooth", 0.5)) < 1e-12);
  assert.equal(lfoValueAt("sine", 1.25), lfoValueAt("sine", 0.25)); // wraps
  assert.equal(lfoValueAt("bogus", 0.25), lfoValueAt("sine", 0.25)); // fallback
  for (const wave of ["sine", "triangle", "square", "sawtooth"]) {
    for (let i = 0; i <= 40; i++) {
      const v = lfoValueAt(wave, i / 40);
      assert.ok(v >= -1 && v <= 1, `${wave} at ${i / 40} = ${v}`);
    }
  }
});

test("unison detunes and pans are symmetric and centred", () => {
  assert.deepEqual(unisonDetunes(1, 50), [0]);
  assert.deepEqual(unisonDetunes(3, 20), [-20, 0, 20]);
  assert.deepEqual(unisonDetunes(2, 15), [-15, 15]);
  assert.equal(unisonDetunes(99, 10).length, 7); // voice count clamped
  const detunes = unisonDetunes(7, 30);
  assert.ok(Math.abs(detunes.reduce((a, b) => a + b, 0)) < 1e-9);
  assert.deepEqual(unisonPans(1, 1), [0]);
  assert.deepEqual(unisonPans(3, 0.6), [-0.6, 0, 0.6]);
});

test("filter envelope moves cutoff by octaves and respects Nyquist cap", () => {
  const filter = { type: "lowpass", cutoffHz: 1000, resonanceQ: 1, envAmountOctaves: 2 };
  assert.equal(modulatedCutoffHz(filter, 0), 1000);
  assert.equal(modulatedCutoffHz(filter, 1), 4000);
  assert.equal(modulatedCutoffHz(filter, 0.5), 2000);
  const hot = { ...filter, cutoffHz: 16000, envAmountOctaves: 6 };
  assert.ok(modulatedCutoffHz(hot, 1, 48000) <= 23900);
  const negative = { ...filter, envAmountOctaves: -2 };
  assert.equal(modulatedCutoffHz(negative, 1), 250);
});

test("bandlimited harmonics: capped below Nyquist, correct series signs", () => {
  assert.equal(maxHarmonic(440, 48000), Math.floor(23900 / 440));
  assert.ok(maxHarmonic(12000, 48000) * 12000 < 24000);
  assert.equal(maxHarmonic(20000, 48000), 1);

  const saw = harmonicCoefficients("sawtooth", 440, 48000);
  assert.ok(saw.harmonics > 10);
  assert.ok(Math.abs(saw.imag[1] - 2 / Math.PI) < 1e-6);
  assert.ok(Math.abs(saw.imag[2] + 1 / Math.PI) < 1e-6); // alternating sign
  assert.equal(saw.real[1], 0);

  const square = harmonicCoefficients("square", 440, 48000);
  assert.ok(Math.abs(square.imag[1] - 4 / Math.PI) < 1e-6);
  assert.equal(square.imag[2], 0); // odd harmonics only
  assert.ok(square.imag[3] > 0 && square.imag[3] < square.imag[1]);

  const tri = harmonicCoefficients("triangle", 440, 48000);
  assert.ok(Math.abs(tri.imag[1] - 8 / Math.PI ** 2) < 1e-6);
  assert.equal(tri.imag[2], 0);
  assert.ok(tri.imag[3] < 0); // alternating odd terms

  const sine = harmonicCoefficients("sine", 440, 48000);
  assert.equal(sine.harmonics, 1);
  assert.equal(sine.imag[1], 1);

  // A very high fundamental keeps only harmonics under Nyquist.
  const high = harmonicCoefficients("sawtooth", 8000, 48000);
  assert.ok(high.harmonics * 8000 < 24000);
  assert.equal(high.imag.length, high.harmonics + 1);
});

test("preset normalize clamps ranges, drops junk, fixes enums", () => {
  const p = normalizeSynthPreset({
    name: "  My Patch  ",
    osc1: { waveform: "bogus", octave: 9, detuneCents: 500, level: 2 },
    unison: { voices: 42, detuneCents: -5 },
    filter: { type: "peaking", cutoffHz: 999999, resonanceQ: 0 },
    ampEnv: { attack: 0, sustain: 7 },
    lfo: { waveform: "random", rateHz: 500, toFilter: -1, toPitch: 2 },
    delay: { feedback: 5, mix: -1 },
    reverb: { decaySeconds: 99 },
    masterVolume: 3,
    hacker: "drop me",
  });
  assert.equal(p.name, "My Patch");
  assert.equal(p.osc1.waveform, "sawtooth");
  assert.equal(p.osc1.octave, 2);
  assert.equal(p.osc1.detuneCents, 100);
  assert.equal(p.osc1.level, 1);
  assert.equal(p.unison.voices, 7);
  assert.equal(p.unison.detuneCents, 0);
  assert.equal(p.filter.type, "lowpass");
  assert.equal(p.filter.cutoffHz, 16000);
  assert.equal(p.ampEnv.attack, 0.001);
  assert.equal(p.ampEnv.sustain, 1);
  assert.equal(p.lfo.waveform, "sine");
  assert.equal(p.lfo.rateHz, 30);
  assert.equal(p.lfo.toFilter, 0);
  assert.equal(p.lfo.toPitch, 1);
  assert.equal(p.delay.feedback, 0.9);
  assert.equal(p.delay.mix, 0);
  assert.equal(p.reverb.decaySeconds, 8);
  assert.equal(p.masterVolume, 1);
  assert.equal("hacker" in p, false);
  // Missing/garbage input yields the init patch, never throws.
  assert.deepEqual(normalizeSynthPreset(null), defaultSynthPreset());
  assert.deepEqual(normalizeSynthPreset("nope"), defaultSynthPreset());
  assert.deepEqual(normalizeSynthPreset([1, 2]), defaultSynthPreset());
});

test("preset serialize/deserialize roundtrip is stable", () => {
  const original = factorySynthPresets().find((p) => p.name === "Warm Pad");
  const text = serializeSynthPreset(original);
  assert.deepEqual(deserializeSynthPreset(text), original);
  assert.deepEqual(deserializeSynthPreset(JSON.parse(text)), original);
  // Serializing an unvalidated patch stores the validated form.
  const messy = { name: "X", filter: { cutoffHz: 10 } };
  assert.equal(deserializeSynthPreset(serializeSynthPreset(messy)).filter.cutoffHz, 40);
  assert.throws(() => deserializeSynthPreset("{not json"));
  assert.throws(() => deserializeSynthPreset("[1,2]"), /JSON object/);
  assert.throws(() => deserializeSynthPreset("42"), /JSON object/);
});

test("preset bank upsert replaces by name, remove and corrupt-bank parse", () => {
  let bank = upsertSynthPreset([], { name: "Alpha", masterVolume: 0.5 });
  bank = upsertSynthPreset(bank, { name: "beta" });
  assert.deepEqual(bank.map((p) => p.name), ["Alpha", "beta"]); // sorted
  bank = upsertSynthPreset(bank, { name: "ALPHA", masterVolume: 0.9 });
  assert.equal(bank.length, 2); // replaced, not duplicated
  assert.equal(bank.find((p) => p.name === "ALPHA").masterVolume, 0.9);
  bank = removeSynthPreset(bank, "alpha");
  assert.deepEqual(bank.map((p) => p.name), ["beta"]);
  assert.deepEqual(parseSynthPresetBank("corrupt{"), []);
  assert.deepEqual(parseSynthPresetBank("{}"), []);
  assert.equal(parseSynthPresetBank(JSON.stringify(bank)).length, 1);
});

test("factory presets are valid, distinct and cover the feature set", () => {
  const presets = factorySynthPresets();
  assert.ok(presets.length >= 6);
  assert.equal(new Set(presets.map((p) => p.name)).size, presets.length);
  for (const preset of presets) {
    assert.deepEqual(normalizeSynthPreset(preset), preset);
    assert.ok(preset.osc1.level > 0);
  }
  // The bank exercises unison, LFO-to-pitch, LFO-to-filter and both sends.
  assert.ok(presets.some((p) => p.unison.voices >= 5));
  assert.ok(presets.some((p) => p.lfo.toPitch > 0));
  assert.ok(presets.some((p) => p.lfo.toFilter >= 0.5));
  assert.ok(presets.every((p) => p.delay.mix >= 0 && p.reverb.mix >= 0));
});
