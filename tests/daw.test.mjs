import test from "node:test";
import assert from "node:assert/strict";
import { createProject, toggleStep, toggleNote, transposeNotes, scaleMidi,
  channelAudible, automationValueAt, addAutomationPoint, scheduleEvents,
  serializeProject, deserializeProject, keyboardMidi, arrangementSeconds,
  PLAYLIST_BARS } from "../studio.js";

test("default project has 8 channels, playlist and fx", () => {
  const p = createProject();
  assert.equal(p.channels.length, 8);
  assert.equal(Object.keys(p.playlist).length, 8);
  assert.ok(p.fx.reverb > 0 && p.automation.length >= 2);
});

test("step and note toggling", () => {
  const p = createProject();
  toggleStep(p, "kick", 1); assert.equal(p.channels[0].steps[1], true);
  toggleStep(p, "kick", 1); assert.equal(p.channels[0].steps[1], false);
  const before = p.channels[5].notes.length;
  toggleNote(p, "keys", 2, 64); assert.equal(p.channels[5].notes.length, before + 1);
  toggleNote(p, "keys", 2, 64); assert.equal(p.channels[5].notes.length, before);
});

test("scale snap and transpose clamp", () => {
  assert.equal(scaleMidi(61, "C"), 60);
  assert.equal(scaleMidi(62, "C"), 62);
  assert.equal(transposeNotes([{ midi: 107 }], 5)[0].midi, 108);
});

test("mute/solo audibility", () => {
  const p = createProject();
  assert.equal(channelAudible(p, p.channels[0]), true);
  p.channels[1].solo = true;
  assert.equal(channelAudible(p, p.channels[0]), false);
  assert.equal(channelAudible(p, p.channels[1]), true);
  p.channels[1].mute = true;
  assert.equal(channelAudible(p, p.channels[1]), false);
});

test("automation interpolation and point add", () => {
  const pts = [{ bar: 0, value: 0 }, { bar: 8, value: 1 }];
  assert.equal(automationValueAt(pts, 4), 0.5);
  assert.equal(automationValueAt(pts, -1), 0);
  const p = createProject(); addAutomationPoint(p, 4, 0.3);
  assert.ok(p.automation.some((x) => x.bar === 4 && x.value === 0.3));
});

test("schedule respects playlist, mute and swing", () => {
  const p = createProject({ swing: 0 });
  const all = scheduleEvents(p);
  assert.ok(all.length > 0 && all.every((e) => e.time >= 0));
  p.playlist.kick = Array(PLAYLIST_BARS).fill(false);
  assert.ok(scheduleEvents(p).every((e) => e.channelId !== "kick"));
  p.channels[1].mute = true;
  assert.ok(scheduleEvents(p).every((e) => e.channelId !== "snare"));
  const swung = createProject({ swing: 0.4 });
  toggleStep(swung, "hat", 1);
  const odd = scheduleEvents(swung).filter((e) => e.channelId === "hat")
    .sort((a, b) => a.time - b.time)[0];
  assert.ok(odd.time > (240 / swung.bpm / 16));
});

test("project serialize roundtrip and validation", () => {
  const p = createProject({ bpm: 120 });
  toggleNote(p, "lead", 3, 76);
  const back = deserializeProject(serializeProject(p));
  assert.equal(back.bpm, 120);
  assert.ok(back.channels.find((c) => c.id === "lead").notes.some((n) => n.midi === 76));
  assert.throws(() => deserializeProject("{}"), /no channels/);
  assert.equal(deserializeProject(serializeProject(createProject({ bpm: 999 }))).bpm, 220);
});

test("keyboard map and arrangement duration", () => {
  assert.equal(keyboardMidi("a"), 60);
  assert.equal(keyboardMidi("k"), 72);
  assert.equal(keyboardMidi("z"), null);
  assert.ok(Math.abs(arrangementSeconds(createProject({ bpm: 120 })) - 16) < 0.01);
});
