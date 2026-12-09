import { test } from "node:test";
import assert from "node:assert/strict";
import { sectionArrangement, sidechainDuckGain, vocalChainSettings, harmonyNote, glueCompressDb } from "../app.js";

test("chorus arrangement is full energy with harmony layer", () => {
  const c = sectionArrangement("Chorus");
  assert.equal(c.energy, 1.0);
  assert.ok(c.layers.includes("harmony") && c.layers.includes("dhol"));
  assert.ok(sectionArrangement("intro").energy < sectionArrangement("verse").energy);
  assert.equal(sectionArrangement("unknown").section, "unknown");
});

test("sidechain ducks on kick then releases to unity", () => {
  assert.ok(sidechainDuckGain(0) < 0.6);
  assert.ok(sidechainDuckGain(1.5) > 0.99);
  assert.equal(sidechainDuckGain(-1), 1);
});

test("chorus vocal chain is wider than verse", () => {
  const chorus = vocalChainSettings("final chorus");
  const verse = vocalChainSettings("verse");
  assert.ok(chorus.doubles > verse.doubles);
  assert.deepEqual(chorus.harmony, [3, 7]);
  assert.ok(chorus.reverbSend > verse.reverbSend);
});

test("harmony notes stay in D natural minor", () => {
  const scalePcs = new Set([2, 4, 5, 7, 9, 10, 0]); // D E F G A Bb C
  for (const midi of [62, 64, 65, 67, 69, 70, 72]) {
    assert.ok(scalePcs.has(((harmonyNote(midi, 3) % 12) + 12) % 12));
    assert.ok(scalePcs.has(((harmonyNote(midi, 7) % 12) + 12) % 12));
    assert.ok(harmonyNote(midi, 7) > harmonyNote(midi, 3));
  }
});

test("glue compression is soft-knee and monotonic", () => {
  assert.equal(glueCompressDb(-30), -30);
  assert.ok(glueCompressDb(0) < 0 && glueCompressDb(0) > -14);
  assert.ok(glueCompressDb(-10) < glueCompressDb(-5));
});

import { buildInstrumentalPlan, generateBeatPattern } from "../app.js";
test("instrumental plan hits full-song duration with section layers", () => {
  const plan = buildInstrumentalPlan({ targetSeconds: 157 });
  assert.ok(plan.durationSec > 140 && plan.durationSec < 175);
  assert.equal(plan.sections.reduce((a, s) => a + s.bars, 0), plan.totalBars);
  assert.ok(plan.sections.at(-2).layers.includes("octave-lead"));
  assert.equal(plan.loudnessTargetLufs, -14);
});
test("barish genre has arpeggio and sparse hats", () => {
  const p = generateBeatPattern({ genre: "barish", mood: "sad", bars: 4 });
  assert.equal(p.arpeggio.length, 32);
  assert.ok(p.drums.hat.length < 32);
});
