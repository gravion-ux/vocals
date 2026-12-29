import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const script = new URL("../tools/reference-master.py", import.meta.url).pathname;

test("reference-master wrapper exists and documents the external tool", () => {
  const src = readFileSync(script, "utf8");
  assert.match(src, /sergree\/matchering/);
  assert.match(src, /GPL-3\.0/);
  assert.match(src, /pip install matchering/);
  // Optional dependency: no vendored code, import is guarded.
  assert.match(src, /except ImportError/);
});

test("reference-master --help works without the external tool installed", () => {
  const out = execFileSync("python3", [script, "--help"], { encoding: "utf8" });
  assert.match(out, /--target/);
  assert.match(out, /--reference/);
  assert.match(out, /--output/);
});

test("reference-master rejects missing input files", () => {
  const run = spawnSync("python3", [script, "--target", "/nope.wav",
    "--reference", "/nope2.wav", "--output", "/tmp/out.wav"], { encoding: "utf8" });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /not found/);
});
