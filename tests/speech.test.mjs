import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeTextForSpeech, numberToWords, detectLanguage, splitSentences,
  buildProsodyPlan, estimateSpeechSeconds, chunkForTts,
  loudnessNormalize, rmsLevel, applyFades, softClip, concatChannels, chordNotes,
} from "../app.js";

test("numberToWords covers the speakable range", () => {
  assert.equal(numberToWords(0), "zero");
  assert.equal(numberToWords(7), "seven");
  assert.equal(numberToWords(42), "forty-two");
  assert.equal(numberToWords(365), "three hundred sixty-five");
  assert.equal(numberToWords(2026), "two thousand twenty-six");
});

test("normalizeTextForSpeech expands symbols and keeps Hindi intact", () => {
  assert.equal(normalizeTextForSpeech("Dr. Rao got 50% & won $5"), "Doctor Rao got fifty percent and won five dollars");
  assert.equal(normalizeTextForSpeech("see https://example.com now"), "see now");
  assert.equal(normalizeTextForSpeech("नमस्ते दोस्तों, आज हम बात करेंगे।"), "नमस्ते दोस्तों, आज हम बात करेंगे।");
  assert.equal(normalizeTextForSpeech(""), "");
});

test("detectLanguage picks Hindi for Devanagari", () => {
  assert.equal(detectLanguage("नमस्ते दोस्तों"), "hi");
  assert.equal(detectLanguage("Hello friends, welcome back"), "en");
  assert.equal(detectLanguage("Namaste doston, ye meri kahani hai"), "en");
});

test("splitSentences handles English and Hindi danda, breathes on commas", () => {
  assert.deepEqual(splitSentences("One. Two! Three?"), ["One.", "Two!", "Three?"]);
  assert.deepEqual(splitSentences("पहला वाक्य। दूसरा वाक्य।"), ["पहला वाक्य।", "दूसरा वाक्य।"]);
  const long = "word ".repeat(30).trim() + ", " + "more ".repeat(30).trim() + ".";
  const chunks = splitSentences(long);
  assert.ok(chunks.length > 1 && chunks.every((c) => c.length <= 130));
  assert.deepEqual(splitSentences(""), []);
});

test("prosody plan varies pitch/rate and adds breath pauses", () => {
  const plan = buildProsodyPlan("Hello friends. How are you? Great!", { emotion: "narrator" });
  assert.equal(plan.length, 3);
  assert.ok(plan.every((s) => s.pauseMs >= 150 && s.pauseMs <= 900));
  assert.ok(plan.every((s) => s.pitch >= 0.5 && s.pitch <= 2 && s.rate >= 0.5 && s.rate <= 1.8));
  // question chunk gets a pitch lift vs plain statement at same drift seed
  const q = buildProsodyPlan("Really?", { emotion: "narrator" })[0];
  const s = buildProsodyPlan("Really.", { emotion: "narrator" })[0];
  assert.ok(q.pitch > s.pitch);
});

test("emotion presets change delivery: sad slower, energetic faster", () => {
  const text = "This is a test sentence for delivery speed.";
  const sad = buildProsodyPlan(text, { emotion: "sad" })[0];
  const fast = buildProsodyPlan(text, { emotion: "energetic" })[0];
  assert.ok(sad.rate < fast.rate);
  assert.ok(sad.pauseMs > fast.pauseMs);
});

test("estimateSpeechSeconds and chunkForTts", () => {
  assert.equal(estimateSpeechSeconds(""), 0);
  assert.ok(estimateSpeechSeconds("one two three four five six seven eight nine ten") > 0);
  const text = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} is here.`).join(" ");
  const chunks = chunkForTts(text, 100);
  assert.ok(chunks.length > 1 && chunks.every((c) => c.length <= 130));
});

test("loudnessNormalize hits target RMS without clipping", () => {
  const quiet = new Float32Array(1000).map((_, i) => 0.05 * Math.sin(i / 10));
  const out = loudnessNormalize(quiet, -16, 0.95);
  const db = 20 * Math.log10(rmsLevel(out));
  assert.ok(Math.abs(db + 16) < 1.5, `RMS ${db}dB`);
  assert.ok(Math.max(...out.map(Math.abs)) <= 0.95);
  assert.deepEqual([...loudnessNormalize(new Float32Array(4))], [0, 0, 0, 0]);
});

test("fades, soft clip and concat behave", () => {
  const s = new Float32Array(44100).fill(1);
  const f = applyFades(s, 44100, 0.05, 0.05);
  assert.equal(f[0], 0);
  assert.ok(f[f.length - 1] < 0.01);
  assert.equal(f[22050], 1);
  const clipped = softClip(new Float32Array([0, 2, -2]));
  assert.ok(Math.abs(clipped[1]) <= 1 && clipped[0] === 0);
  const joined = concatChannels([new Float32Array([1, 2]), new Float32Array([3])]);
  assert.deepEqual([...joined], [1, 2, 3]);
});

test("chordNotes: minor degrees use a minor third", () => {
  const major = chordNotes(48, 0);
  const minor = chordNotes(48, 9);
  assert.equal(major[1] - major[0], 4);
  assert.equal(minor[1] - minor[0], 3);
});
