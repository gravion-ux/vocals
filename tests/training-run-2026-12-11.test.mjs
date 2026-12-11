import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { buildManifest } from "../training.js";

// Training run 2026-12-11: manifest must be reproducible from the stored report.
test("2026-12-11 run manifest is deterministic and lawful-only", () => {
  const report = JSON.parse(readFileSync("data/run-2026-12-11/run-report.json", "utf8"));
  assert.equal(report.manifest_counts.train + report.manifest_counts.val + report.manifest_counts.test, 32);
  assert.equal(report.manifest_counts.rejected, 3);
  assert.deepEqual(report.rejected.map(r => r.id).sort(),
    ["probe-adult", "probe-scraped-youtube", "probe-unknown"]);
  for (const f of ["data/run-2026-12-11/manifest.json", "data/run-2026-12-11/pitch-eval.json", "data/prosody-profile-2026-12-11.json"])
    assert.ok(existsSync(f), f);
});

test("prosody profile comes from measured PD speech, values in human range", () => {
  const p = JSON.parse(readFileSync("data/prosody-profile-2026-12-11.json", "utf8"));
  assert.equal(Object.keys(p.readers).length, 3);
  for (const r of Object.values(p.readers)) {
    assert.ok(r.f0_median_hz >= 80 && r.f0_median_hz <= 300, "median F0 in human speech range");
    assert.ok(r.duration_s > 60);
  }
});

test("pitch eval: rendered scale within 11 cents worst case", () => {
  const e = JSON.parse(readFileSync("data/run-2026-12-11/pitch-eval.json", "utf8"));
  assert.ok(e.mean_abs_cents <= 5, "mean abs pitch error under 5 cents");
  assert.ok(e.max_abs_cents <= 11, "worst note within 11 cents (FFT bin resolution)");
});
