// Singing run 2026-12-11 manifest: 3 real PD sung clips (Wikimedia Commons,
// Caruso, license verified) + 24 synthetic singing phrases (own data) +
// the same 3 deliberate gate probes as run 1 (must be rejected).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { buildManifest, buildGravionTrainingJob } from "../../training.js";

const HERE = new URL(".", import.meta.url).pathname;
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

const items = [
  { id: "caruso-faust-omerveille", source: "wikimedia-commons", license: "public-domain",
    licenseVerified: true, hash: sha(HERE + "caruso-faust-omerveille.ogg"),
    kind: "sung-audio", note: "Gounod Faust 'O merveille', Caruso & Journet, PD (Commons LicenseShortName)" },
  { id: "caruso-handel-ombramaifu", source: "wikimedia-commons", license: "public-domain",
    licenseVerified: true, hash: sha(HERE + "caruso-handel-ombramaifu.ogg"),
    kind: "sung-audio", note: "Handel 'Ombra mai fu', Caruso, PD (Commons LicenseShortName)" },
  { id: "caruso-melba-osoavefanciulla", source: "wikimedia-commons", license: "public-domain",
    licenseVerified: true, hash: sha(HERE + "caruso-melba-osoavefanciulla.ogg"),
    kind: "sung-audio", note: "Puccini 'O soave fanciulla', Caruso & Melba, PD (Commons LicenseShortName)" },
];

const phrases = JSON.parse(readFileSync(HERE + "synthetic-phrases.json", "utf8"));
for (const p of phrases) {
  items.push({ id: p.id, source: "synthetic-self", license: "own",
    hash: "syn-" + p.id, kind: "sung-synthetic",
    note: `${p.key} ${p.kind}, vibrato 5.5 Hz +/-30 cents, ${p.duration_s}s` });
}

// Deliberate gate probes — must all be rejected.
items.push(
  { id: "probe-scraped-youtube", source: "scraped-youtube", license: "copyrighted-scraped" },
  { id: "probe-unknown", source: "unknown-site", license: "unknown" },
  { id: "probe-adult", source: "adult-site", license: "adult", adult: true },
);

const manifest = buildManifest(items);
const job = buildGravionTrainingJob({ manifest, task: "singing", epochs: 3 });
const report = {
  date: "2026-12-11", run: "singing",
  submitted: items.length,
  accepted: manifest.accepted.length,
  counts: manifest.counts,
  rejected: manifest.rejected,
  test_split: manifest.accepted.filter((a) => a.split === "test").map((a) => a.id),
  job,
};
writeFileSync(HERE + "manifest.json", JSON.stringify(manifest, null, 2));
writeFileSync(HERE + "run-report.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
