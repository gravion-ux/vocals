import test from "node:test";
import assert from "node:assert/strict";
import {
  humanizeSettings, isStressedWord, microTimingJitterMs, pitchContour,
  contourMeanCents, centsToRatio, splitPhrases, planHumanDelivery,
  vibratoEnvelope, vibratoOffsetCents, vibratoCurve, vibratoDelayDepthSec,
  FORMANT_PRESETS, formantFilterPlan, detectVowel,
  breathEnvelope, breathSchedule, breathTimesForBuffer,
} from "../humanvoice.js";

test("humanize mapping: 0 is off, monotonic, capped at human ranges", () => {
  const off = humanizeSettings(0);
  assert.equal(off.declinationCents, 0);
  assert.equal(off.phraseFinalLengthening, 1);
  assert.equal(off.microJitterMs, 0);
  assert.equal(off.vibrato.depthCents, 0);
  assert.equal(off.formantAmount, 0);
  assert.equal(off.breath.level, 0);
  assert.equal(off.breath.probability, 0);
  const mid = humanizeSettings(0.5), full = humanizeSettings(1);
  for (const k of ["declinationCents", "stressEmphasisCents", "microJitterMs", "formantAmount"]) {
    assert.ok(mid[k] > 0 && full[k] > mid[k], k);
  }
  assert.ok(full.vibrato.depthCents > mid.vibrato.depthCents);
  assert.ok(full.vibrato.onsetSec < mid.vibrato.onsetSec); // enters sooner
  assert.ok(full.breath.level > mid.breath.level);
  // Natural caps even at max, and out-of-range input clamps.
  assert.ok(full.vibrato.rateHz >= 4.8 && full.vibrato.rateHz <= 6);
  assert.ok(full.vibrato.depthCents <= 40);
  assert.deepEqual(humanizeSettings(5), full);
  assert.deepEqual(humanizeSettings(-1), off);
});

test("stress detection: content words and caps, not stopwords", () => {
  assert.equal(isStressedWord("protector", 2), true);
  assert.equal(isStressedWord("the", 1), false);
  assert.equal(isStressedWord("hai", 3), false);
  assert.equal(isStressedWord("NEVER", 1), true);
  assert.equal(isStressedWord("Gravion", 2), true);  // mid-phrase capital
  assert.equal(isStressedWord("go", 1), false);
  assert.equal(isStressedWord("", 0), false);
});

test("pitch contour declines across a declarative phrase", () => {
  const c = pitchContour("this is my story and that is it", { humanize: 1, seed: "t" });
  assert.equal(c.length, 8);
  assert.ok(c[0].cents > c[c.length - 1].cents + 40, "declination fall");
  // Flat when humanize is off (no declination, no stress, no wobble).
  const flat = pitchContour("this is my story today", { humanize: 0, seed: "t" });
  assert.ok(flat.every((p) => p.cents === 0 && p.durationScale === 1 && p.jitterMs === 0));
});

test("question contour rises at the end instead of falling flat", () => {
  const q = pitchContour("are you ready for this journey?", { humanize: 1, seed: "t" });
  const d = pitchContour("are you ready for this journey.", { humanize: 1, seed: "t" });
  assert.ok(q[q.length - 1].cents > d[d.length - 1].cents + 30);
});

test("phrase-final lengthening stretches last word most", () => {
  const c = pitchContour("welcome to my studio friends", { humanize: 1, seed: "t" });
  const last = c[c.length - 1], penult = c[c.length - 2], first = c[0];
  assert.ok(last.durationScale > penult.durationScale);
  assert.ok(penult.durationScale > 1);
  assert.ok(last.durationScale >= 1.4);
  assert.ok(first.durationScale <= last.durationScale);
});

test("stressed words get pitch emphasis in the contour", () => {
  const c = pitchContour("we NEVER give up on dreams", { humanize: 1, seed: "t" });
  const never = c.find((p) => p.word === "NEVER");
  assert.equal(never.stress, true);
  assert.ok(never.cents > c[0].cents);
  assert.ok(never.durationScale > 1);
});

test("micro timing jitter is seeded, bounded and reproducible", () => {
  const a = microTimingJitterMs("seed", 3, 28);
  assert.equal(a, microTimingJitterMs("seed", 3, 28));
  assert.ok(Math.abs(a) <= 28);
  assert.equal(microTimingJitterMs("seed", 3, 0), 0);
  const values = new Set(Array.from({ length: 20 }, (_, i) => microTimingJitterMs("s", i, 28)));
  assert.ok(values.size > 10, "jitter varies per word");
});

test("delivery plan: pitch/rate/pause per phrase, breaths between", () => {
  const plan = planHumanDelivery("Welcome friends. This is my story, in my own voice. Are you ready?",
    { humanize: 1, basePitch: 1, baseRate: 1, seed: "demo" });
  assert.equal(plan.length, 3);
  assert.ok(plan.every((p) => p.pitch >= 0.5 && p.pitch <= 2 && p.rate >= 0.5 && p.rate <= 1.8));
  assert.ok(plan.every((p) => p.contour.length > 0 && p.pauseMs >= 60));
  assert.equal(plan[0].breathBefore, null); // never before the first phrase
  // Deterministic for the same seed.
  assert.deepEqual(plan, planHumanDelivery("Welcome friends. This is my story, in my own voice. Are you ready?",
    { humanize: 1, basePitch: 1, baseRate: 1, seed: "demo" }));
  // Humanize 0 = flat pitch, base rate, no breaths.
  const flat = planHumanDelivery("One line here. Another line follows.", { humanize: 0 });
  assert.ok(flat.every((p) => p.pitch === 1 && p.rate === 1 && p.breathBefore === null));
  assert.deepEqual(planHumanDelivery("", {}), []);
});

test("contour mean and cents ratio math", () => {
  assert.equal(contourMeanCents([]), 0);
  assert.equal(contourMeanCents([{ cents: 100 }, { cents: -100 }]), 0);
  assert.ok(Math.abs(centsToRatio(1200) - 2) < 1e-9);
  assert.ok(Math.abs(centsToRatio(0) - 1) < 1e-9);
});

test("vibrato: silent during onset delay, ramps in smoothly, bounded depth", () => {
  const opts = { rateHz: 5.4, depthCents: 35, onsetSec: 0.25, rampSec: 0.4 };
  assert.equal(vibratoEnvelope(0.1, opts), 0);
  assert.equal(vibratoOffsetCents(0.1, opts), 0);
  assert.ok(vibratoEnvelope(0.45, opts) > 0 && vibratoEnvelope(0.45, opts) < 1);
  assert.equal(vibratoEnvelope(2, opts), 1);
  const curve = vibratoCurve(2, opts, 0.01);
  const peak = Math.max(...curve.map((p) => Math.abs(p.cents)));
  assert.ok(peak <= 35 && peak > 25, `peak ${peak}`);
  // Early wobble is shallower than late wobble (natural ramp).
  const early = Math.max(...curve.filter((p) => p.t < 0.5).map((p) => Math.abs(p.cents)));
  const late = Math.max(...curve.filter((p) => p.t > 1.2).map((p) => Math.abs(p.cents)));
  assert.ok(early < late);
  assert.equal(vibratoOffsetCents(2, { depthCents: 0 }), 0);
});

test("vibrato delay depth converts cents to seconds sanely", () => {
  assert.equal(vibratoDelayDepthSec({ depthCents: 0 }), 0);
  const d = vibratoDelayDepthSec({ rateHz: 5.4, depthCents: 35 });
  assert.ok(d > 0.0002 && d < 0.002, String(d));
  assert.ok(vibratoDelayDepthSec({ rateHz: 5.4, depthCents: 70 }) > d);
});

test("formant presets: vowel F1/F2 in human ranges, distinct per vowel", () => {
  for (const v of ["a", "e", "i", "o", "u"]) {
    const p = FORMANT_PRESETS[v];
    assert.ok(p.f1 >= 200 && p.f1 <= 900, `${v} f1`);
    assert.ok(p.f2 >= 700 && p.f2 <= 2600, `${v} f2`);
    assert.ok(p.f2 > p.f1, `${v} f2>f1`);
  }
  assert.ok(FORMANT_PRESETS.i.f2 > FORMANT_PRESETS.u.f2); // front vs back vowel
  assert.ok(FORMANT_PRESETS.a.f1 > FORMANT_PRESETS.i.f1); // open vs close vowel
});

test("formant filter plan scales with amount and respects Nyquist", () => {
  const off = formantFilterPlan("a", 0);
  assert.ok(off.every((b) => b.gainDb === 0 && b.type === "peaking"));
  const half = formantFilterPlan("a", 0.5);
  const full = formantFilterPlan("a", 1);
  assert.ok(full[0].gainDb > half[0].gainDb && half[0].gainDb > 0);
  assert.equal(full[0].frequency, FORMANT_PRESETS.a.f1);
  assert.equal(full[1].frequency, FORMANT_PRESETS.a.f2);
  const lowRate = formantFilterPlan("i", 1, 8000);
  assert.ok(lowRate.every((b) => b.frequency < 4000));
  // Unknown vowel falls back to neutral instead of throwing.
  assert.equal(formantFilterPlan("zzz", 1)[0].frequency, FORMANT_PRESETS.neutral.f1);
});

test("detectVowel picks the dominant vowel", () => {
  assert.equal(detectVowel("banana"), "a");
  assert.equal(detectVowel("see"), "e");
  assert.equal(detectVowel("rhythm"), null);
  assert.equal(detectVowel(""), null);
});

test("breath envelope is a click-free raised cosine", () => {
  assert.equal(breathEnvelope(0, 0.4), 0);
  assert.equal(breathEnvelope(0.4, 0.4), 0);
  assert.ok(Math.abs(breathEnvelope(0.2, 0.4) - 1) < 0.01);
  assert.ok(breathEnvelope(0.1, 0.4) > 0 && breathEnvelope(0.1, 0.4) < 1);
});

test("breath scheduling: none at level 0, seeded, between phrases only", () => {
  const phrases = splitPhrases("First line here. Second line follows now. Third line ends it. Fourth line too.");
  assert.equal(phrases.length, 4);
  assert.deepEqual(breathSchedule(phrases, { humanize: 0 }), []);
  assert.deepEqual(breathSchedule(phrases, { level: 0 }), []);
  assert.deepEqual(breathSchedule(["only one"], { humanize: 1 }), []);
  const breaths = breathSchedule(phrases, { humanize: 1, seed: "demo" });
  assert.ok(breaths.length >= 1);
  assert.ok(breaths.every((b) => b.beforeIndex >= 1 && b.beforeIndex < phrases.length));
  assert.ok(breaths.every((b) => b.gain > 0 && b.gain <= 0.8 && b.durationSec >= 0.12 && b.durationSec <= 0.8));
  assert.ok(breaths.every((b) => b.filterHz >= 900 && b.filterHz <= 1600));
  assert.deepEqual(breaths, breathSchedule(phrases, { humanize: 1, seed: "demo" }));
  // Adjustable level scales gain.
  const quiet = breathSchedule(phrases, { humanize: 1, seed: "demo", level: 0.1 });
  assert.ok(quiet.every((b) => b.gain <= 0.2));
});

test("breath times for a buffer land inside the buffer, in order", () => {
  const phrases = splitPhrases("First line here. Second line follows now. Third line ends it.");
  const timed = breathTimesForBuffer(phrases, 9, { humanize: 1, seed: "demo" });
  assert.ok(timed.length >= 1);
  assert.ok(timed.every((b) => b.startSec >= 0 && b.startSec + b.durationSec <= 9.001));
  const starts = timed.map((b) => b.startSec);
  assert.deepEqual(starts, [...starts].sort((a, b) => a - b));
  assert.deepEqual(breathTimesForBuffer(phrases, 0, { humanize: 1 }), []);
});
