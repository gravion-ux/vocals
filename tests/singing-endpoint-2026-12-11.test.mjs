import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const DIR = new URL("../data/run-2026-12-11-singing/", import.meta.url).pathname;
const WAV = DIR + "chiaki-twinkle-2026-12-11.wav";

// Minimal 16-bit PCM WAV reader (no deps): header + RMS + duration.
function readWav(path) {
  const b = readFileSync(path);
  assert.equal(b.toString("ascii", 0, 4), "RIFF");
  assert.equal(b.toString("ascii", 8, 12), "WAVE");
  let off = 12;
  let fmt = null;
  let dataOff = -1;
  let dataLen = 0;
  while (off + 8 <= b.length) {
    const id = b.toString("ascii", off, off + 4);
    const size = b.readUInt32LE(off + 4);
    if (id === "fmt ") {
      fmt = {
        audioFormat: b.readUInt16LE(off + 8),
        channels: b.readUInt16LE(off + 10),
        sampleRate: b.readUInt32LE(off + 12),
        bitsPerSample: b.readUInt16LE(off + 22),
      };
    } else if (id === "data") {
      dataOff = off + 8;
      dataLen = size;
      break;
    }
    off += 8 + size + (size % 2);
  }
  assert.ok(fmt, "fmt chunk found");
  assert.ok(dataOff > 0, "data chunk found");
  const bytesPerSample = fmt.bitsPerSample / 8;
  const n = Math.floor(dataLen / bytesPerSample / fmt.channels);
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const v = b.readInt16LE(dataOff + i * bytesPerSample * fmt.channels) / 32768;
    sumSq += v * v;
  }
  return { ...fmt, samples: n, duration_s: n / fmt.sampleRate, rms: Math.sqrt(sumSq / n) };
}

test("singing endpoint: Chiaki render exists and is real 44.1kHz audio", () => {
  assert.ok(existsSync(WAV), "Chiaki render WAV exists");
  const w = readWav(WAV);
  assert.equal(w.audioFormat, 1); // PCM
  assert.equal(w.sampleRate, 44100);
  assert.equal(w.channels, 1);
  assert.equal(w.bitsPerSample, 16);
  assert.ok(w.duration_s > 5 && w.duration_s < 10, `duration ${w.duration_s}s`);
  assert.ok(w.rms > 0.05, `RMS ${w.rms} — not silence`);
});

test("singing endpoint: score is the Twinkle first line in English", () => {
  const score = JSON.parse(readFileSync(DIR + "chiaki-twinkle-score.json", "utf8"));
  assert.equal(score.bpm, 100);
  assert.match(score.phonemizer, /English/);
  assert.equal(score.notes.length, 7);
  assert.deepEqual(score.notes.map((n) => n[0]),
    ["Twin", "kle", "twin", "kle", "lit", "tle", "star"]);
  assert.deepEqual(score.notes.map((n) => n[1]),
    ["C4", "C4", "G4", "G4", "A4", "A4", "G4"]);
});

test("singing endpoint: free-routes map and endpoint report exist", () => {
  assert.ok(existsSync(DIR + "free-routes-2026-12-11.md"));
  const routes = readFileSync(DIR + "free-routes-2026-12-11.md", "utf8");
  assert.match(routes, /OpenUtau-Chiaki CLI/);
  assert.match(routes, /DiffSinger/);
  assert.match(routes, /ElevenLabs free tier/);
  const report = readFileSync(DIR + "SINGING-ENDPOINT-2026-12-11.md", "utf8");
  assert.match(report, /249–264 Hz/);
  assert.match(report, /380–445 Hz/);
  assert.match(report, /user creates a free account \+ API key/);
});
