import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { licenseGate, buildManifest } from "../training.js";

const DIR = new URL("../data/run-2026-12-11-singing/", import.meta.url).pathname;
const load = (n) => JSON.parse(readFileSync(DIR + n, "utf8"));

test("singing run: real PD sung clips exist with verified licences", () => {
  const stats = load("singing-stats.json");
  assert.equal(Object.keys(stats).length, 3);
  for (const [name, s] of Object.entries(stats)) {
    assert.match(s.license, /public-domain/);
    assert.ok(existsSync(DIR + name + ".ogg"));
    assert.ok(s.duration_s > 100);
    assert.ok(s.f0_median_hz >= 150 && s.f0_median_hz <= 350);
    assert.ok(s.vibrato_rate_hz >= 3.5 && s.vibrato_rate_hz <= 8);
    assert.ok(s.vibrato_depth_cents > 0 && s.vibrato_depth_cents < 100);
  }
});

test("singing run: synthetic phrases cover 4 keys with vibrato", () => {
  const phrases = load("synthetic-phrases.json");
  assert.equal(phrases.length, 24);
  assert.deepEqual([...new Set(phrases.map((p) => p.key))].sort(), ["Am", "C", "D", "G"]);
  assert.ok(phrases.every((p) => p.vibrato_rate_hz === 5.5 && p.vibrato_depth_cents === 30));
  assert.ok(phrases.every((p) => p.notes.length >= 3));
});

test("singing run: pitch eval measured on 164 known notes", () => {
  const ev = load("pitch-eval-singing.json");
  assert.equal(ev.notes_total, 164);
  assert.equal(ev.notes_within_25_cents, 164);
  assert.ok(ev.mean_abs_cents > 0 && ev.mean_abs_cents < 25);
  assert.ok(ev.worst_abs_cents < 50);
});

test("singing run: manifest accepted 27, rejected only the 3 probes", () => {
  const report = load("run-report.json");
  assert.equal(report.submitted, 30);
  assert.equal(report.accepted, 27);
  assert.equal(report.counts.rejected, 3);
  assert.deepEqual(report.rejected.map((r) => r.id).sort(),
    ["probe-adult", "probe-scraped-youtube", "probe-unknown"]);
  assert.equal(report.job.task, "singing");
  assert.equal(report.job.lawfulOnly, true);
  assert.equal(report.test_split.length, 2);
});

test("singing run: gate still refuses scraped, unknown and adult data", () => {
  assert.equal(licenseGate({ source: "scraped-youtube", license: "copyrighted-scraped" }).ok, false);
  assert.equal(licenseGate({ source: "x", license: "unknown" }).ok, false);
  assert.equal(licenseGate({ source: "x", license: "public-domain", adult: true }).ok, false);
  assert.equal(licenseGate({ source: "wikimedia-commons", license: "public-domain" }).ok, true);
  assert.equal(licenseGate({ source: "synthetic-self", license: "own" }).ok, true);
  assert.deepEqual(buildManifest([]).counts, { train: 0, val: 0, test: 0, rejected: 0 });
});

test("singing run: endpoint evaluation exists; a free endpoint is now connected", () => {
  const text = readFileSync(DIR + "endpoints-2026-12-11.md", "utf8");
  assert.match(text, /ACE Studio/);
  assert.match(text, /DiffSinger/);
  assert.match(text, /OpenUTAU/);
  assert.match(text, /ElevenLabs/);
  // Superseded 2026-12-11 by the free-route run: Chiaki CLI connected.
  const connected = readFileSync(DIR + "SINGING-ENDPOINT-2026-12-11.md", "utf8");
  assert.match(connected, /a real\s+singing endpoint IS connected/i);
  assert.match(connected, /OpenUTAU-Chiaki CLI/);
  assert.match(connected, /NOT a true singing model of the user's voice/i);
});
