// Vocals Studio — browser DAW: channel rack, piano roll, playlist, mixer, FX,
// automation, keyboard input, project save/load and WAV arrangement export.
// Pure logic is exported for tests; browser UI is guarded below.
// Created by Priyanshu Kumar Thakur (Gravion).

export const STEPS_PER_BAR = 16;
export const PLAYLIST_BARS = 8;
export const INSTRUMENTS = ["kick", "snare", "hat", "clap", "bass", "keys", "lead", "pad"];
export const OSC_TYPES = ["sine", "triangle", "sawtooth", "square"];
export const KEY_OFFSETS_STUDIO = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
export const KEYBOARD_MAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14 };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : lo));
const steps = (on = []) => Array.from({ length: STEPS_PER_BAR }, (_, i) => on.includes(i));

export function defaultFx() {
  return { reverb: 0.18, delay: 0.12, delayTime: 0.28, eqLow: 0, eqHigh: 0,
    compressor: 0.5, distortion: 0, chorus: 0.15 };
}

export function createChannel(name, instrument, rootMidi = 60) {
  return { id: name.toLowerCase().replace(/\W+/g, "-"), name, instrument,
    osc: instrument === "bass" ? "sawtooth" : instrument === "lead" ? "square" : "triangle",
    rootMidi, steps: steps(), notes: [], volume: 0.8, pan: 0, mute: false, solo: false };
}

export function createProject(overrides = {}) {
  const channels = [
    createChannel("Kick", "kick", 36), createChannel("Snare", "snare", 38),
    createChannel("Hat", "hat", 42), createChannel("Clap", "clap", 39),
    createChannel("Bass", "bass", 36), createChannel("Keys", "keys", 60),
    createChannel("Lead", "lead", 72), createChannel("Pad", "pad", 57),
  ];
  channels[0].steps = steps([0, 4, 8, 12]);
  channels[1].steps = steps([4, 12]);
  channels[2].steps = steps([2, 6, 10, 14]);
  channels[4].notes = [0, 3, 6, 10].map((s, i) => ({ step: s * 2, midi: 36 + [0, 0, 3, 5][i], length: 2, velocity: 0.9 }));
  channels[5].notes = [0, 4, 8, 12].map((s) => ({ step: s, midi: 60, length: 4, velocity: 0.6 }));
  return { version: 2, title: "Untitled", bpm: 95, swing: 0.08, key: "D",
    masterVolume: 0.9, channels, fx: defaultFx(),
    playlist: Object.fromEntries(channels.map((c) => [c.id, Array(PLAYLIST_BARS).fill(true)])),
    automation: [{ bar: 0, value: 0.9 }, { bar: PLAYLIST_BARS, value: 0.9 }],
    ...overrides };
}

export function toggleStep(project, channelId, step) {
  const ch = project.channels.find((c) => c.id === channelId);
  if (!ch || step < 0 || step >= STEPS_PER_BAR) return project;
  ch.steps[step] = !ch.steps[step];
  return project;
}

export function toggleNote(project, channelId, step, midi, length = 2, velocity = 0.85) {
  const ch = project.channels.find((c) => c.id === channelId);
  if (!ch) return project;
  const i = ch.notes.findIndex((n) => n.step === step && n.midi === midi);
  if (i >= 0) ch.notes.splice(i, 1);
  else ch.notes.push({ step: clamp(step, 0, 63), midi: clamp(midi, 12, 108),
    length: clamp(length, 1, 16), velocity: clamp(velocity, 0.05, 1) });
  ch.notes.sort((a, b) => a.step - b.step || a.midi - b.midi);
  return project;
}

export function transposeNotes(notes, semitones) {
  return notes.map((n) => ({ ...n, midi: clamp(n.midi + semitones, 12, 108) }));
}

export function scaleMidi(midi, key = "C") {
  const scale = [0, 2, 3, 5, 7, 8, 10]; // natural minor
  const root = KEY_OFFSETS_STUDIO[key] ?? 0;
  const rel = ((midi - root) % 12 + 12) % 12;
  if (scale.includes(rel)) return midi;
  const down = [...scale].reverse().find((s) => s < rel) ?? 0;
  return midi - (rel - down);
}

export function channelAudible(project, channel) {
  if (channel.mute) return false;
  const anySolo = project.channels.some((c) => c.solo);
  return !anySolo || channel.solo;
}

export function automationValueAt(points, bar) {
  if (!points?.length) return 1;
  const pts = [...points].sort((a, b) => a.bar - b.bar);
  if (bar <= pts[0].bar) return pts[0].value;
  for (let i = 1; i < pts.length; i++) {
    if (bar <= pts[i].bar) {
      const span = pts[i].bar - pts[i - 1].bar || 1;
      const t = (bar - pts[i - 1].bar) / span;
      return pts[i - 1].value + (pts[i].value - pts[i - 1].value) * t;
    }
  }
  return pts[pts.length - 1].value;
}

export function addAutomationPoint(project, bar, value) {
  project.automation = project.automation.filter((p) => Math.abs(p.bar - bar) > 0.01);
  project.automation.push({ bar: clamp(bar, 0, PLAYLIST_BARS), value: clamp(value, 0, 1.2) });
  project.automation.sort((a, b) => a.bar - b.bar);
  return project;
}

export function barSeconds(bpm) { return 240 / clamp(bpm, 40, 220); }
export function arrangementSeconds(project) { return PLAYLIST_BARS * barSeconds(project.bpm); }

export function scheduleEvents(project) {
  const stepSec = barSeconds(project.bpm) / STEPS_PER_BAR;
  const events = [];
  for (const ch of project.channels) {
    if (!channelAudible(project, ch)) continue;
    const clips = project.playlist[ch.id] ?? Array(PLAYLIST_BARS).fill(true);
    for (let bar = 0; bar < PLAYLIST_BARS; bar++) {
      if (!clips[bar]) continue;
      const swingAt = (step) => (step % 2 === 1 ? project.swing * stepSec : 0);
      ch.steps.forEach((on, step) => {
        if (on) events.push({ time: (bar * STEPS_PER_BAR + step) * stepSec + swingAt(step),
          channelId: ch.id, instrument: ch.instrument, midi: ch.rootMidi, velocity: 0.9,
          lengthSec: stepSec, volume: ch.volume, pan: ch.pan, osc: ch.osc });
      });
      for (const n of ch.notes) {
        const step = n.step % STEPS_PER_BAR;
        events.push({ time: (bar * STEPS_PER_BAR + step) * stepSec + swingAt(step),
          channelId: ch.id, instrument: ch.instrument, midi: n.midi, velocity: n.velocity,
          lengthSec: n.length * stepSec, volume: ch.volume, pan: ch.pan, osc: ch.osc });
      }
    }
  }
  return events.sort((a, b) => a.time - b.time);
}

export function serializeProject(project) { return JSON.stringify(project); }

export function deserializeProject(text) {
  const raw = typeof text === "string" ? JSON.parse(text) : text;
  if (!raw || !Array.isArray(raw.channels) || !raw.channels.length) throw new Error("Invalid project: no channels");
  const base = createProject();
  const project = { ...base, ...raw, fx: { ...defaultFx(), ...(raw.fx || {}) } };
  project.bpm = clamp(project.bpm, 40, 220);
  project.swing = clamp(project.swing, 0, 0.5);
  project.channels = raw.channels.map((c) => ({ ...createChannel(c.name || "Channel", c.instrument || "keys"),
    ...c, steps: Array.from({ length: STEPS_PER_BAR }, (_, i) => !!c.steps?.[i]),
    notes: Array.isArray(c.notes) ? c.notes.filter((n) => Number.isFinite(n.midi)) : [] }));
  project.playlist = Object.fromEntries(project.channels.map((c) =>
    [c.id, Array.from({ length: PLAYLIST_BARS }, (_, i) => raw.playlist?.[c.id]?.[i] !== false)]));
  project.automation = Array.isArray(raw.automation) && raw.automation.length ? raw.automation : base.automation;
  return project;
}

export function keyboardMidi(key, baseMidi = 60) {
  const offset = KEYBOARD_MAP[String(key).toLowerCase()];
  return offset === undefined ? null : baseMidi + offset;
}

// ---------------- Browser UI ----------------
if (typeof document !== "undefined" && document.getElementById("studio")) {
  const $ = (id) => document.getElementById(id);
  let project = createProject();
  try { const saved = localStorage.getItem("vocals-studio-project");
    if (saved) project = deserializeProject(saved); } catch { /* fresh project */ }
  let selected = project.channels[5].id;
  let ctx = null, playing = null;

  const status = (m) => { $("studioStatus").textContent = m; };
  const save = () => localStorage.setItem("vocals-studio-project", serializeProject(project));

  function render() {
    $("stBpm").value = project.bpm; $("stSwing").value = project.swing;
    $("stKey").value = project.key; $("stMaster").value = project.masterVolume;
    // Channel rack
    $("rack").innerHTML = project.channels.map((ch) => `
      <div class="rack-row ${ch.id === selected ? "sel" : ""}">
        <button class="ch-name" data-select="${ch.id}">${ch.name}</button>
        ${ch.steps.map((on, s) => `<button class="step ${on ? "on" : ""} ${s % 4 === 0 ? "beat" : ""}" data-step="${ch.id}:${s}" aria-label="${ch.name} step ${s + 1}"></button>`).join("")}
      </div>`).join("");
    // Piano roll: 2 octaves around selected channel root, 16 steps
    const ch = project.channels.find((c) => c.id === selected);
    const top = ch.rootMidi + 12;
    let roll = "";
    for (let midi = top; midi >= top - 23; midi--) {
      const black = [1, 3, 6, 8, 10].includes(midi % 12);
      roll += `<div class="roll-row"><span class="roll-key ${black ? "black" : ""}">${midi % 12 === 0 ? "C" + (midi / 12 - 1) : ""}</span>` +
        Array.from({ length: 16 }, (_, s) => {
          const on = ch.notes.some((n) => n.step === s && n.midi === midi);
          return `<button class="roll-cell ${on ? "on" : ""} ${black ? "black" : ""}" data-note="${s}:${midi}"></button>`;
        }).join("") + "</div>";
    }
    $("pianoRoll").innerHTML = roll;
    $("rollTitle").textContent = `Piano Roll — ${ch.name} (${ch.osc})`;
    // Playlist
    $("playlist").innerHTML = project.channels.map((c) => `
      <div class="rack-row"><span class="ch-name">${c.name}</span>
      ${project.playlist[c.id].map((on, b) => `<button class="clip ${on ? "on" : ""}" data-clip="${c.id}:${b}">Bar ${b + 1}</button>`).join("")}
      </div>`).join("");
    // Mixer
    $("mixer").innerHTML = project.channels.map((c) => `
      <div class="mix-strip"><strong>${c.name}</strong>
        <label>Vol <input type="range" min="0" max="1.2" step="0.01" value="${c.volume}" data-vol="${c.id}"></label>
        <label>Pan <input type="range" min="-1" max="1" step="0.01" value="${c.pan}" data-pan="${c.id}"></label>
        <label>Osc <select data-osc="${c.id}">${OSC_TYPES.map((o) => `<option ${o === c.osc ? "selected" : ""}>${o}</option>`).join("")}</select></label>
        <div class="row"><button class="btn ghost ${c.mute ? "active" : ""}" data-mute="${c.id}">Mute</button>
        <button class="btn ghost ${c.solo ? "active" : ""}" data-solo="${c.id}">Solo</button></div>
      </div>`).join("");
    // FX
    for (const [id, key] of [["fxReverb","reverb"],["fxDelay","delay"],["fxEqLow","eqLow"],
      ["fxEqHigh","eqHigh"],["fxComp","compressor"],["fxDist","distortion"],["fxChorus","chorus"]])
      $(id).value = project.fx[key];
    // Automation lane (SVG polyline, click adds point)
    const pts = project.automation.map((p) =>
      `${(p.bar / PLAYLIST_BARS) * 100},${100 - (p.value / 1.2) * 100}`).join(" ");
    $("automation").innerHTML =
      `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${pts}"/></svg>`;
    save();
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-step],[data-note],[data-clip],[data-select],[data-mute],[data-solo]");
    if (!t) return;
    if (t.dataset.select) selected = t.dataset.select;
    if (t.dataset.step) { const [id, s] = t.dataset.step.split(":"); toggleStep(project, id, +s); }
    if (t.dataset.note) { const [s, m] = t.dataset.note.split(":").map(Number);
      toggleNote(project, selected, s, scaleMidi(m, project.key)); previewNote(m); }
    if (t.dataset.clip) { const [id, b] = t.dataset.clip.split(":");
      project.playlist[id][+b] = !project.playlist[id][+b]; }
    if (t.dataset.mute) { const c = project.channels.find((x) => x.id === t.dataset.mute); c.mute = !c.mute; }
    if (t.dataset.solo) { const c = project.channels.find((x) => x.id === t.dataset.solo); c.solo = !c.solo; }
    render();
  });
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.vol) project.channels.find((c) => c.id === t.dataset.vol).volume = +t.value;
    if (t.dataset.pan) project.channels.find((c) => c.id === t.dataset.pan).pan = +t.value;
    if (t.dataset.osc) { project.channels.find((c) => c.id === t.dataset.osc).osc = t.value; render(); }
    if (t.id === "stBpm") project.bpm = clamp(+t.value, 40, 220);
    if (t.id === "stSwing") project.swing = clamp(+t.value, 0, 0.5);
    if (t.id === "stKey") project.key = t.value;
    if (t.id === "stMaster") project.masterVolume = +t.value;
    const fxMap = { fxReverb: "reverb", fxDelay: "delay", fxEqLow: "eqLow", fxEqHigh: "eqHigh",
      fxComp: "compressor", fxDist: "distortion", fxChorus: "chorus" };
    if (fxMap[t.id]) project.fx[fxMap[t.id]] = +t.value;
    save();
  });
  $("automation").addEventListener("click", (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    addAutomationPoint(project, ((e.clientX - r.left) / r.width) * PLAYLIST_BARS,
      (1 - (e.clientY - r.top) / r.height) * 1.2);
    render();
  });

  // ---- Audio engine (shared by live playback + offline WAV export) ----
  function buildChain(ac, destination) {
    const fx = project.fx;
    const input = ac.createGain();
    const low = ac.createBiquadFilter(); low.type = "lowshelf"; low.frequency.value = 200; low.gain.value = fx.eqLow * 12;
    const high = ac.createBiquadFilter(); high.type = "highshelf"; high.frequency.value = 6000; high.gain.value = fx.eqHigh * 12;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -12 - fx.compressor * 18; comp.ratio.value = 2 + fx.compressor * 8;
    const shaper = ac.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1;
      curve[i] = fx.distortion > 0.01 ? Math.tanh(x * (1 + fx.distortion * 8)) : x; }
    shaper.curve = curve;
    const master = ac.createGain(); master.gain.value = project.masterVolume;
    input.connect(low).connect(high).connect(shaper).connect(comp).connect(master).connect(destination);
    // Reverb send (generated impulse)
    const verb = ac.createConvolver();
    const len = ac.sampleRate * 1.6, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4); }
    verb.buffer = ir;
    const verbGain = ac.createGain(); verbGain.gain.value = fx.reverb;
    input.connect(verb).connect(verbGain).connect(master);
    // Delay send
    const delay = ac.createDelay(1); delay.delayTime.value = fx.delayTime;
    const fb = ac.createGain(); fb.gain.value = 0.35;
    const delayGain = ac.createGain(); delayGain.gain.value = fx.delay;
    input.connect(delay); delay.connect(fb).connect(delay); delay.connect(delayGain).connect(master);
    // Chorus send (modulated delay)
    const chorus = ac.createDelay(0.05); chorus.delayTime.value = 0.02;
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.8;
    const lfoGain = ac.createGain(); lfoGain.gain.value = 0.006;
    lfo.connect(lfoGain).connect(chorus.delayTime); lfo.start();
    const chorusGain = ac.createGain(); chorusGain.gain.value = fx.chorus * 0.6;
    input.connect(chorus).connect(chorusGain).connect(master);
    return { input, master };
  }

  function playEvent(ac, dest, ev, when) {
    const gain = ac.createGain();
    const pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    gain.gain.value = ev.velocity * ev.volume;
    if (pan) { pan.pan.value = ev.pan; gain.connect(pan).connect(dest); } else gain.connect(dest);
    const freq = 440 * Math.pow(2, (ev.midi - 69) / 12);
    if (["snare", "hat", "clap"].includes(ev.instrument)) {
      const len = ac.sampleRate * (ev.instrument === "hat" ? 0.05 : 0.18);
      const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ac.createBufferSource(); src.buffer = buf;
      const f = ac.createBiquadFilter(); f.type = "highpass";
      f.frequency.value = ev.instrument === "hat" ? 7000 : 1500;
      src.connect(f).connect(gain); src.start(when);
    } else {
      const osc = ac.createOscillator();
      osc.type = ev.osc; osc.frequency.setValueAtTime(
        ev.instrument === "kick" ? 150 : freq, when);
      if (ev.instrument === "kick") osc.frequency.exponentialRampToValueAtTime(45, when + 0.12);
      const env = ac.createGain();
      const dur = Math.max(0.12, ev.lengthSec);
      env.gain.setValueAtTime(1, when);
      env.gain.exponentialRampToValueAtTime(0.001, when + dur);
      osc.connect(env).connect(gain); osc.start(when); osc.stop(when + dur + 0.05);
    }
  }

  function previewNote(midi) {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    const ch = project.channels.find((c) => c.id === selected);
    playEvent(ctx, ctx.destination, { instrument: ch.instrument, midi, velocity: 0.8,
      volume: ch.volume, pan: ch.pan, osc: ch.osc, lengthSec: 0.35 }, ctx.currentTime);
  }
  document.addEventListener("keydown", (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
    // Forge Synth owns A-L while its keyboard toggle is on (see synth.js).
    if (document.getElementById("synKeyboardEnabled")?.checked) return;
    const midi = keyboardMidi(e.key, 60);
    if (midi !== null) previewNote(scaleMidi(midi, project.key));
  });

  $("stPlay").addEventListener("click", () => {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (playing) { playing.forEach((n) => { try { n.stop(); } catch {} }); playing = null;
      $("stPlay").textContent = "▶ Play arrangement"; return; }
    const { input, master } = buildChain(ctx, ctx.destination);
    const t0 = ctx.currentTime + 0.1;
    for (let bar = 0; bar <= PLAYLIST_BARS; bar++)
      master.gain.linearRampToValueAtTime(
        project.masterVolume * automationValueAt(project.automation, bar),
        t0 + bar * barSeconds(project.bpm));
    const events = scheduleEvents(project);
    events.forEach((ev) => playEvent(ctx, input, ev, t0 + ev.time));
    playing = [master];
    $("stPlay").textContent = "■ Stop";
    status(`Playing ${events.length} events, ${arrangementSeconds(project).toFixed(1)}s arrangement.`);
    setTimeout(() => { playing = null; $("stPlay").textContent = "▶ Play arrangement"; },
      arrangementSeconds(project) * 1000 + 300);
  });

  $("stExportWav").addEventListener("click", async () => {
    const sr = 44100, dur = arrangementSeconds(project) + 1;
    const off = new OfflineAudioContext(2, Math.ceil(sr * dur), sr);
    const { input } = buildChain(off, off.destination);
    scheduleEvents(project).forEach((ev) => playEvent(off, input, ev, ev.time + 0.05));
    const buf = await off.startRendering();
    const { encodeWav } = await import("./app.js");
    const blob = new Blob([encodeWav([buf.getChannelData(0), buf.getChannelData(1)], sr)],
      { type: "audio/wav" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "vocals-studio-arrangement.wav"; a.click();
    status("Arrangement WAV exported.");
  });

  $("stExportJson").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([serializeProject(project)], { type: "application/json" }));
    a.download = "vocals-studio-project.json"; a.click();
  });
  $("stImportJson").addEventListener("change", async (e) => {
    try { project = deserializeProject(await e.target.files[0].text());
      selected = project.channels[0].id; render(); status("Project imported."); }
    catch (err) { status("Import failed: " + err.message); }
  });
  $("stClear").addEventListener("click", () => { project = createProject(); render(); status("New project."); });

  render();
}
