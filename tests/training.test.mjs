import { test } from "node:test";
import assert from "node:assert/strict";
import { LAWFUL_SOURCES, licenseGate, buildManifest, wordErrorRate, buildGravionTrainingJob } from "../training.js";

test("sources all carry a licence", () => {
  assert.ok(LAWFUL_SOURCES.length >= 10);
  for (const s of LAWFUL_SOURCES) assert.ok(s.license && s.use);
});
test("license gate accepts lawful, rejects blocked/unknown", () => {
  assert.equal(licenseGate({ license: "CC-BY-4.0" }).ok, true);
  assert.equal(licenseGate({ license: "public-domain" }).ok, true);
  assert.equal(licenseGate({ license: "own-consent", consent: true }).ok, true);
  assert.equal(licenseGate({ license: "own-consent" }).ok, false);
  assert.equal(licenseGate({ license: "unknown" }).ok, false);
  assert.equal(licenseGate({ license: "CC-BY-4.0", adult: true }).ok, false);
  assert.equal(licenseGate({ license: "CC-per-track" }).ok, false);
  assert.equal(licenseGate({ license: "CC-per-track", licenseVerified: true }).ok, true);
});
test("manifest dedupes, splits deterministically, rejects unlawful", () => {
  const items = Array.from({ length: 50 }, (_, i) => ({ id: "a" + i, hash: "h" + i, license: "CC0-1.0" }));
  items.push({ id: "dup", hash: "h0", license: "CC0-1.0" });
  items.push({ id: "bad", hash: "hb", license: "copyrighted-scraped" });
  const m = buildManifest(items);
  assert.equal(m.accepted.length, 50);
  assert.equal(m.counts.rejected, 2);
  assert.equal(m.counts.train + m.counts.val + m.counts.test, 50);
  assert.deepEqual(buildManifest(items).counts, m.counts);
});
test("wer", () => {
  assert.equal(wordErrorRate("hello world", "hello world"), 0);
  assert.equal(wordErrorRate("hello world", "hello"), 0.5);
  assert.equal(wordErrorRate("", ""), 0);
});
test("training job requires lawful manifest", () => {
  const m = buildManifest([{ id: "x", hash: "x", license: "own" }]);
  const job = buildGravionTrainingJob({ manifest: m, task: "singing" });
  assert.equal(job.lawfulOnly, true);
  assert.throws(() => buildGravionTrainingJob({ manifest: { accepted: [] } }));
  assert.throws(() => buildGravionTrainingJob({ manifest: m, task: "nope" }));
});
