import test from "node:test";
import assert from "node:assert/strict";
import { rankVoices, pickBestVoice, validateTtsEndpoint, swingDelaySec, generateMelody,
  arrangementEnergy, masterStereo, peakLimit, analyzeLoudness, mergePronunciation, applyPronunciation } from "../app.js";

test("voice ranking prefers natural language-matched voices", () => {
  const voices = [
    { name: "eSpeak Compact", lang: "en-US", localService: true },
    { name: "Microsoft Aria Natural", lang: "en-US", localService: false },
    { name: "Hindi Voice", lang: "hi-IN", localService: true },
  ];
  assert.equal(pickBestVoice(voices, "en").name, "Microsoft Aria Natural");
  assert.equal(pickBestVoice(voices, "hi").name, "Hindi Voice");
  assert.equal(rankVoices([], "en").length, 0);
});

test("endpoint validation: https anywhere, http localhost only", () => {
  assert.equal(validateTtsEndpoint("https://api.example.com/v1/").ok, true);
  assert.equal(validateTtsEndpoint("http://localhost:8880/v1").ok, true);
  assert.equal(validateTtsEndpoint("http://evil.example.com/v1").ok, false);
  assert.equal(validateTtsEndpoint("not a url").ok, false);
  assert.equal(validateTtsEndpoint("").ok, false);
});

test("swing delays odd 16ths only", () => {
  assert.equal(swingDelaySec(0, 120, 0.14), 0);
  assert.ok(swingDelaySec(1, 120, 0.14) > 0);
  assert.equal(swingDelaySec(1, 120, 0), 0);
});

test("melody is seeded, in-range and deterministic", () => {
  const a = generateMelody({ seed: "forge-1", mood: "sad", key: "C", bars: 4 });
  const b = generateMelody({ seed: "forge-1", mood: "sad", key: "C", bars: 4 });
  assert.deepEqual(a, b);
  assert.ok(a.length > 4 && a.every((n) => n.step < 64 && n.velocity > 0 && n.velocity <= 1));
});

test("arrangement energy shapes intro to chorus", () => {
  assert.ok(arrangementEnergy(0, 4) < arrangementEnergy(3, 4));
  assert.equal(arrangementEnergy(2, 4), 1);
});

test("mastering chain limits peaks and hits loudness", () => {
  const sr = 44100, n = sr;
  const mk = (f) => new Float32Array(n).map((_, i) => 0.2 * Math.sin(2 * Math.PI * f * i / sr) + 0.05);
  const [l, r] = masterStereo([mk(220), mk(330)], { preset: "streaming" });
  const peak = Math.max(...l.map(Math.abs), ...r.map(Math.abs));
  assert.ok(peak <= 0.96, `peak ${peak}`);
  const stats = analyzeLoudness(l.slice(sr * 0.2, sr * 0.8));
  assert.ok(Math.abs(stats.rmsDb + 14) < 2.5, `rms ${stats.rmsDb}`);
});

test("peak limiter never exceeds ceiling", () => {
  const hot = new Float32Array(2000).map((_, i) => (i % 100 === 0 ? 2 : 0.5));
  assert.ok(Math.max(...peakLimit(hot, 0.9).map(Math.abs)) <= 0.9);
});

test("builtin pronunciation applies, user dict wins", () => {
  assert.match(applyPronunciation("Priyanshu Thakur", mergePronunciation({})), /Pree-yaan-shu/);
  assert.equal(applyPronunciation("Gravion", mergePronunciation({ gravion: "custom" })), "Custom");
});
