// Training run 2026-12-11 — lawful ingest only.
// Sources: LibriVox PD audio (3 clips), Gutenberg PD text (Sonnet 18, 14 lines),
// synthetic items generated locally (own). Gate rejects scraped/unknown.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { licenseGate, buildManifest, buildGravionTrainingJob, wordErrorRate } from "../../training.js";

const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const items = [];
// 1. LibriVox audio — public domain (CC public domain mark 1.0, verified on archive.org metadata)
for (const f of ["sonnet_gilder_alp_64kb.mp3", "sonnet_gilder_bk_64kb.mp3", "sonnet_gilder_ccs_64kb.mp3"]) {
  const buf = readFileSync(`data/run-2026-12-11/${f}`);
  items.push({ id: `librivox-${f}`, hash: sha(buf), license: "public-domain", source: "librivox", kind: "speech", bytes: buf.length });
}
// 2. Gutenberg text — Shakespeare Sonnet 18, public domain
const sonnet = JSON.parse(readFileSync("data/run-2026-12-11/sonnet18-lines.json", "utf8"));
sonnet.forEach((line, i) => items.push({
  id: `gutenberg-sonnet18-line${i + 1}`, hash: sha(Buffer.from(line)),
  license: "public-domain", source: "project-gutenberg", kind: "text", text: line,
}));
// 3. Synthetic singing/speaking patterns — own, generated locally (C-major phrase, MIDI 60..72)
const scale = [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60];
scale.forEach((midi, i) => items.push({
  id: `synthetic-note-${i}`, hash: sha(Buffer.from(`synthetic-note-${midi}-${i}`)),
  license: "own", source: "synthetic-self", kind: "synthetic", midi,
}));
// 4. Deliberate gate probes (must be rejected, proves the gate is live in this run)
items.push({ id: "probe-scraped-youtube", hash: sha(Buffer.from("probe1")), license: "copyrighted-scraped", source: "scraped-youtube" });
items.push({ id: "probe-unknown", hash: sha(Buffer.from("probe2")), license: "unknown", source: "unknown" });
items.push({ id: "probe-adult", hash: sha(Buffer.from("probe3")), license: "CC-BY-4.0", source: "adult-site", adult: true });

const manifest = buildManifest(items);
const jobs = {
  speaking: buildGravionTrainingJob({ manifest, task: "speaking", epochs: 3 }),
  singing: buildGravionTrainingJob({ manifest, task: "singing", epochs: 3 }),
  writing: buildGravionTrainingJob({ manifest, task: "writing", epochs: 3 }),
};
// WER sanity on the eval hook itself (reference vs identical hypothesis = 0; one word dropped)
const werCheck = { identical: wordErrorRate(sonnet[0], sonnet[0]), oneWordDropped: wordErrorRate(sonnet[0], sonnet[0].split(" ").slice(0, -1).join(" ")) };

const report = {
  run: "2026-12-11", pipeline: "vocals v1.10.0 training.js",
  items_submitted: items.length,
  manifest_counts: manifest.counts,
  rejected: manifest.rejected,
  accepted_by_source: Object.fromEntries([...new Set(manifest.accepted.map(a => a.source))].map(s => [s, manifest.accepted.filter(a => a.source === s).length])),
  jobs: { speaking: { epochs: jobs.speaking.epochs, train_n: jobs.speaking.train.length, val_n: jobs.speaking.val.length },
          singing: { epochs: jobs.singing.epochs, train_n: jobs.singing.train.length, val_n: jobs.singing.val.length },
          writing: { epochs: jobs.writing.epochs, train_n: jobs.writing.train.length, val_n: jobs.writing.val.length } },
  wer_hook_check: werCheck,
  test_split_ids: manifest.accepted.filter(a => a.split === "test").map(a => a.id),
};
writeFileSync("data/run-2026-12-11/manifest.json", JSON.stringify({ accepted: manifest.accepted, rejected: manifest.rejected }, null, 2));
writeFileSync("data/run-2026-12-11/run-report.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
