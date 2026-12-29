import test from "node:test";
import assert from "node:assert/strict";
import { createDawProject, addClip, moveClip, removeClip, trackAudible,
  projectDuration, applyPreset, FX_PRESETS, addTake, selectTake, removeTake,
  encodeWav } from "../daw.js";

test("default project: vocals/beat/harmony tracks with fx presets", () => {
  const p = createDawProject();
  assert.deepEqual(p.tracks.map((t) => t.name), ["Vocals", "Beat", "Harmony"]);
  assert.equal(p.tracks[0].fx.reverb, FX_PRESETS.vocal.reverb);
  assert.ok(p.tracks.every((t) => t.volume > 0 && t.pan === 0));
});

test("clips add/move/remove and project duration", () => {
  const p = createDawProject();
  const c = addClip(p, p.tracks[0].id, { name: "verse", start: 2, duration: 8 });
  addClip(p, p.tracks[1].id, { name: "beat", start: 0, duration: 16 });
  assert.equal(projectDuration(p), 16);
  moveClip(p, c.id, -5); assert.equal(c.start, 0);
  moveClip(p, c.id, 4); assert.equal(c.start, 4);
  removeClip(p, c.id); assert.equal(p.clips.length, 1);
});

test("mute/solo audibility", () => {
  const p = createDawProject();
  assert.ok(p.tracks.every((t) => trackAudible(p, t)));
  p.tracks[0].solo = true;
  assert.equal(trackAudible(p, p.tracks[0]), true);
  assert.equal(trackAudible(p, p.tracks[1]), false);
  p.tracks[0].mute = true;
  assert.equal(trackAudible(p, p.tracks[0]), false);
});

test("fx presets apply and are copies", () => {
  const p = createDawProject();
  applyPreset(p.tracks[0], "hall");
  assert.equal(p.tracks[0].fx.reverb, FX_PRESETS.hall.reverb);
  p.tracks[0].fx.reverb = 0;
  assert.notEqual(FX_PRESETS.hall.reverb, 0);
  applyPreset(p.tracks[0], "nope");
  assert.equal(p.tracks[0].fx.reverb, 0);
});

test("takes select/delete removes linked clips", () => {
  const p = createDawProject();
  const t1 = addTake(p, { duration: 5 });
  const t2 = addTake(p, { duration: 6 });
  assert.equal(t2.selected, true); assert.equal(t1.selected, false);
  selectTake(p, t1.id); assert.equal(t1.selected, true);
  addClip(p, p.tracks[0].id, { duration: 5, takeId: t1.id });
  removeTake(p, t1.id);
  assert.equal(p.takes.length, 1); assert.equal(p.clips.length, 0);
});

test("WAV encoder writes valid RIFF header and clamps", () => {
  const buf = encodeWav([new Float32Array([0, 2, -2]), new Float32Array([0.5, -0.5, 0])], 44100);
  const v = new DataView(buf);
  assert.equal(String.fromCharCode(...new Uint8Array(buf, 0, 4)), "RIFF");
  assert.equal(v.getUint16(22, true), 2);
  assert.equal(v.getUint32(24, true), 44100);
  assert.equal(buf.byteLength, 44 + 3 * 2 * 2);
  assert.equal(v.getInt16(44 + 4, true), 0x7fff);
});
