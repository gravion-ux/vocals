import test from "node:test";
import assert from "node:assert/strict";
import { parseLyricsSections, expandSongStructure, buildSingingPlan,
  vibratoCentsAt, formantSafePitch, validateSingingEndpoint,
  drumFillSteps, generateBeatPattern } from "../app.js";

const LYRICS = `[Verse]
Raaton me jaaga, sapna adhoora tha
Dard tha seene me, phir bhi khada tha
[Chorus]
Main protector hu, rukna nahi hai
Kal mera hoga, ye iraada mera`;

test("lyrics parse into named sections", () => {
  const s = parseLyricsSections(LYRICS);
  assert.deepEqual(s.map((x) => x.name), ["verse", "chorus"]);
  assert.equal(s[0].lines.length, 2);
  assert.equal(parseLyricsSections("plain line").length, 1);
  assert.deepEqual(parseLyricsSections(""), []);
});

test("structure expands to a full song arrangement", () => {
  const plan = expandSongStructure(parseLyricsSections(LYRICS));
  assert.deepEqual(plan.map((x) => x.name),
    ["intro", "verse", "pre-chorus", "chorus", "verse", "final-chorus", "outro"]);
  assert.ok(plan.find((x) => x.name === "chorus").energy > plan[0].energy);
  assert.equal(plan.reduce((a, x) => a + x.bars, 0), 40);
});

test("singing plan is seeded, timed and carries vibrato", () => {
  const a = buildSingingPlan(LYRICS, { bpm: 95, key: "D", mood: "cinematic", seed: "forge" });
  const b = buildSingingPlan(LYRICS, { bpm: 95, key: "D", mood: "cinematic", seed: "forge" });
  assert.deepEqual(a, b);
  assert.equal(a.length, 4);
  assert.ok(a.every((l) => l.notes.length > 0 && l.vibrato.depthCents > 0 && l.beats >= 2));
  assert.ok(a[1].startBeat > a[0].startBeat);
  const chorus = a.find((l) => l.section === "chorus");
  assert.ok(chorus.vibrato.depthCents > a[0].vibrato.depthCents);
});

test("vibrato ramps in after onset, never before", () => {
  assert.equal(vibratoCentsAt(0.05, {}), 0);
  assert.ok(Math.abs(vibratoCentsAt(0.6, { depthCents: 30 })) <= 30);
  assert.notEqual(vibratoCentsAt(0.55, { depthCents: 30 }), 0);
});

test("formant-safe pitch clamps and moves formants less", () => {
  const up = formantSafePitch(12);
  assert.equal(up.semitones, 7);
  assert.ok(up.formantRatio < up.ratio && up.formantRatio > 1);
  assert.equal(formantSafePitch(0).ratio, 1);
});

test("singing endpoint validation reuses TTS safety rules", () => {
  assert.equal(validateSingingEndpoint("http://localhost:7860/diffsinger").kind, "diffsinger");
  assert.equal(validateSingingEndpoint("https://example.com/openutau").kind, "openutau");
  assert.equal(validateSingingEndpoint("https://api.example.com/v1").kind, "openai-compatible");
  assert.equal(validateSingingEndpoint("http://evil.example.com/sing").ok, false);
});

test("drum fills land on the last bar only", () => {
  assert.deepEqual(drumFillSteps(0, 4), []);
  assert.deepEqual(drumFillSteps(3, 4), [60, 61, 62, 63]);
  const p = generateBeatPattern({ seed: 7, genre: "pop", bars: 4 });
  assert.deepEqual(p.fills, [60, 61, 62, 63]);
});

import { buildGravionMusicRequest, parseGravionMusicResponse, GRAVION_MUSIC_MODEL } from "../app.js";

test("gravion music request carries brief, structure and singing plan", () => {
  const req = buildGravionMusicRequest({ prompt: "motivational anthem", lyrics: LYRICS, bpm: 95, key: "D", mood: "cinematic" });
  assert.equal(req.model, GRAVION_MUSIC_MODEL.id);
  assert.equal(req.module, "music");
  assert.equal(req.kind, "track");
  assert.match(req.brief, /Kind: track/);
  assert.match(req.brief, /Duration: 101 seconds/);
  assert.equal(req.structure.length, 7);
  assert.equal(req.singingPlan.length, 4);
  assert.ok(req.melody.length > 0);
});

test("gravion instrumental request is a score with no singing plan", () => {
  const req = buildGravionMusicRequest({ lyrics: LYRICS, instrumental: true });
  assert.equal(req.kind, "score");
  assert.deepEqual(req.singingPlan, []);
});

test("gravion brief response parses back into fields", () => {
  const req = buildGravionMusicRequest({ prompt: "anthem", lyrics: LYRICS, bpm: 95 });
  const parsed = parseGravionMusicResponse(req.brief);
  assert.equal(parsed.kind, "track");
  assert.equal(parsed.durationSec, req.durationSec);
  assert.equal(parsed.request, "anthem");
  assert.match(parseGravionMusicResponse("Track plan: steady, 90 seconds.").plan, /Track plan/);
  assert.equal(validateSingingEndpoint("http://localhost:8000/gravion/music").kind, "gravion");
});
