// Vocals DAW — multi-track audio timeline, mic takes, per-track FX, stems.
// Original work by Priyanshu Kumar Thakur. Web Audio API only, no uploads.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : lo));
let seq = 0;
const uid = (p) => `${p}-${++seq}-${Math.random().toString(36).slice(2, 7)}`;

export const FX_PRESETS = {
  clean:   { reverb: 0.08, delay: 0,    eqLow: 0,    eqMid: 0,    eqHigh: 0,    comp: 0.2 },
  vocal:   { reverb: 0.28, delay: 0.12, eqLow: -0.2, eqMid: 0.15, eqHigh: 0.25, comp: 0.55 },
  hall:    { reverb: 0.6,  delay: 0.2,  eqLow: 0,    eqMid: -0.1, eqHigh: 0.1,  comp: 0.3 },
  slap:    { reverb: 0.1,  delay: 0.45, eqLow: -0.1, eqMid: 0.1,  eqHigh: 0.2,  comp: 0.4 },
  beat:    { reverb: 0.05, delay: 0,    eqLow: 0.3,  eqMid: 0,    eqHigh: 0.15, comp: 0.65 },
  harmony: { reverb: 0.4,  delay: 0.18, eqLow: -0.25,eqMid: 0,    eqHigh: 0.2,  comp: 0.35 },
};
export const defaultTrackFx = () => ({ ...FX_PRESETS.clean });

export function createTrack(name = "Track") {
  return { id: uid("trk"), name, mute: false, solo: false, volume: 0.9, pan: 0, fx: defaultTrackFx() };
}
export function createDawProject() {
  const tracks = [createTrack("Vocals"), createTrack("Beat"), createTrack("Harmony")];
  tracks[0].fx = { ...FX_PRESETS.vocal }; tracks[1].fx = { ...FX_PRESETS.beat };
  tracks[2].fx = { ...FX_PRESETS.harmony };
  return { tracks, clips: [], takes: [], loop: false, bpm: 95 };
}
export function addClip(project, trackId, { name = "Clip", start = 0, duration = 1, takeId = null } = {}) {
  const clip = { id: uid("clip"), trackId, name, start: clamp(start, 0, 3600),
    duration: clamp(duration, 0.05, 3600), takeId };
  project.clips.push(clip); return clip;
}
export function moveClip(project, clipId, start) {
  const c = project.clips.find((x) => x.id === clipId);
  if (c) c.start = clamp(start, 0, 3600);
  return c;
}
export function removeClip(project, clipId) {
  project.clips = project.clips.filter((c) => c.id !== clipId);
}
export function trackAudible(project, track) {
  if (track.mute) return false;
  const anySolo = project.tracks.some((t) => t.solo);
  return !anySolo || track.solo;
}
export function projectDuration(project) {
  return project.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
}
export function applyPreset(track, presetName) {
  if (FX_PRESETS[presetName]) track.fx = { ...FX_PRESETS[presetName] };
  return track.fx;
}
export function addTake(project, { name, duration }) {
  const take = { id: uid("take"), name: name || `Take ${project.takes.length + 1}`,
    duration: clamp(duration, 0, 3600), selected: true };
  project.takes.forEach((t) => { t.selected = false; });
  project.takes.push(take); return take;
}
export function selectTake(project, takeId) {
  project.takes.forEach((t) => { t.selected = t.id === takeId; });
}
export function removeTake(project, takeId) {
  project.takes = project.takes.filter((t) => t.id !== takeId);
  project.clips = project.clips.filter((c) => c.takeId !== takeId);
}
// 16-bit PCM WAV encoder (interleaved).
export function encodeWav(channels, sampleRate) {
  const nCh = channels.length, len = channels[0]?.length || 0;
  const buf = new ArrayBuffer(44 + len * nCh * 2), v = new DataView(buf);
  const wstr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  wstr(0, "RIFF"); v.setUint32(4, 36 + len * nCh * 2, true); wstr(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nCh, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * nCh * 2, true);
  v.setUint16(32, nCh * 2, true); v.setUint16(34, 16, true); wstr(36, "data");
  v.setUint32(40, len * nCh * 2, true);
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < nCh; c++) {
    const s = clamp(channels[c][i], -1, 1);
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
  }
  return buf;
}

/* ---------------- browser UI ---------------- */
if (typeof document !== "undefined" && document.getElementById("dawTimeline")) {
  const $ = (id) => document.getElementById(id);
  const project = createDawProject();
  const buffers = new Map(); // takeId/clipId -> AudioBuffer
  let ac = null, playing = null, selectedTrack = project.tracks[0].id;
  const PX = 40; // px per second
  const status = (m) => { $("dawStatus").textContent = m; };
  const ctx = () => (ac ??= new (window.AudioContext || window.webkitAudioContext)());

  function impulse(acx, seconds = 1.8) {
    const rate = acx.sampleRate, buf = acx.createBuffer(2, rate * seconds, rate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2.2; }
    return buf;
  }
  // Per-track chain: EQ low/mid/high -> comp -> dry + reverb/delay sends -> pan -> gain
  function trackChain(acx, track, destination) {
    const input = acx.createGain();
    const low = acx.createBiquadFilter(); low.type = "lowshelf"; low.frequency.value = 200;
    low.gain.value = track.fx.eqLow * 12;
    const mid = acx.createBiquadFilter(); mid.type = "peaking"; mid.frequency.value = 1000;
    mid.gain.value = track.fx.eqMid * 12;
    const high = acx.createBiquadFilter(); high.type = "highshelf"; high.frequency.value = 5000;
    high.gain.value = track.fx.eqHigh * 12;
    const comp = acx.createDynamicsCompressor();
    comp.threshold.value = -6 - track.fx.comp * 24; comp.ratio.value = 1 + track.fx.comp * 11;
    const pan = acx.createStereoPanner(); pan.pan.value = clamp(track.pan, -1, 1);
    const gain = acx.createGain(); gain.gain.value = track.volume;
    input.connect(low).connect(mid).connect(high).connect(comp).connect(pan).connect(gain).connect(destination);
    if (track.fx.reverb > 0) {
      const conv = acx.createConvolver(); conv.buffer = impulse(acx);
      const wet = acx.createGain(); wet.gain.value = track.fx.reverb;
      comp.connect(conv).connect(wet).connect(pan);
    }
    if (track.fx.delay > 0) {
      const delay = acx.createDelay(2); delay.delayTime.value = 60 / project.bpm * 0.75;
      const fb = acx.createGain(); fb.gain.value = 0.35;
      const wet = acx.createGain(); wet.gain.value = track.fx.delay * 0.6;
      comp.connect(delay); delay.connect(fb).connect(delay); delay.connect(wet).connect(pan);
    }
    return input;
  }
  function scheduleInto(acx, destination, onlyTrackId = null) {
    const t0 = acx.currentTime + 0.08, sources = [];
    for (const track of project.tracks) {
      if (onlyTrackId && track.id !== onlyTrackId) continue;
      if (!onlyTrackId && !trackAudible(project, track)) continue;
      const chain = trackChain(acx, track, destination);
      for (const clip of project.clips.filter((c) => c.trackId === track.id)) {
        const buffer = buffers.get(clip.takeId) || buffers.get(clip.id);
        if (!buffer) continue;
        const src = acx.createBufferSource(); src.buffer = buffer;
        src.connect(chain); src.start(t0 + clip.start); sources.push(src);
      }
    }
    return { t0, sources };
  }
  function stop() {
    if (!playing) return;
    playing.sources.forEach((s) => { try { s.stop(); } catch {} });
    cancelAnimationFrame(playing.raf); playing = null;
    $("dawPlayhead").style.left = "0px"; status("Stopped.");
  }
  function play() {
    stop();
    if (!project.clips.length) return status("Pehle clip add karo — record ya upload.");
    const acx = ctx(); acx.resume();
    const master = acx.createGain(); master.gain.value = 0.95; master.connect(acx.destination);
    const { t0, sources } = scheduleInto(acx, master);
    const dur = Math.max(projectDuration(project), 0.1);
    playing = { sources, raf: 0 };
    const tick = () => {
      if (!playing) return;
      const pos = acx.currentTime - t0;
      if (pos >= dur) {
        if (project.loop) return play();
        return stop();
      }
      $("dawPlayhead").style.left = `${Math.max(0, pos) * PX}px`;
      playing.raf = requestAnimationFrame(tick);
    };
    tick(); status(`Playing ${dur.toFixed(1)}s${project.loop ? " (loop)" : ""}.`);
  }
  async function renderWav(onlyTrackId = null) {
    const dur = Math.max(projectDuration(project), 0.1) + 2; // FX tail
    const off = new OfflineAudioContext(2, Math.ceil(dur * 44100), 44100);
    scheduleInto(off, off.destination, onlyTrackId);
    const rendered = await off.startRendering();
    return new Blob([encodeWav([rendered.getChannelData(0), rendered.getChannelData(1)], 44100)],
      { type: "audio/wav" });
  }
  const download = (blob, name) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  function render() {
    const tl = $("dawTimeline"); tl.innerHTML = "";
    const width = Math.max(640, (projectDuration(project) + 4) * PX);
    for (const track of project.tracks) {
      const row = document.createElement("div"); row.className = "daw-row";
      const head = document.createElement("div"); head.className = "daw-head";
      head.innerHTML = `<button class="daw-name" data-sel="${track.id}">${track.name}</button>
        <button data-mute="${track.id}" class="${track.mute ? "on" : ""}">M</button>
        <button data-solo="${track.id}" class="${track.solo ? "on" : ""}">S</button>
        <label>Vol <input type="range" min="0" max="1.5" step="0.01" value="${track.volume}" data-vol="${track.id}"></label>
        <label>Pan <input type="range" min="-1" max="1" step="0.01" value="${track.pan}" data-pan="${track.id}"></label>`;
      const lane = document.createElement("div"); lane.className = "daw-lane";
      lane.style.width = `${width}px`; lane.dataset.track = track.id;
      for (const clip of project.clips.filter((c) => c.trackId === track.id)) {
        const el = document.createElement("div"); el.className = "daw-clip";
        el.style.left = `${clip.start * PX}px`; el.style.width = `${Math.max(24, clip.duration * PX)}px`;
        el.textContent = clip.name; el.title = `${clip.name} · ${clip.duration.toFixed(1)}s · drag to move, double-click to delete`;
        el.addEventListener("pointerdown", (e) => {
          const startX = e.clientX, orig = clip.start;
          const mv = (ev) => { moveClip(project, clip.id, orig + (ev.clientX - startX) / PX);
            el.style.left = `${clip.start * PX}px`; };
          const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); render(); };
          addEventListener("pointermove", mv); addEventListener("pointerup", up);
        });
        el.addEventListener("dblclick", () => { removeClip(project, clip.id); render(); });
        lane.appendChild(el);
      }
      row.append(head, lane); tl.appendChild(row);
    }
    const ph = document.createElement("div"); ph.id = "dawPlayhead"; ph.className = "daw-playhead";
    tl.appendChild(ph);
    renderFx(); renderTakes();
  }
  function renderFx() {
    const track = project.tracks.find((t) => t.id === selectedTrack) || project.tracks[0];
    $("dawFxTitle").textContent = `FX rack — ${track.name}`;
    for (const k of ["reverb", "delay", "eqLow", "eqMid", "eqHigh", "comp"]) {
      const el = $(`dawFx-${k}`); if (el) el.value = track.fx[k];
    }
  }
  function renderTakes() {
    const box = $("dawTakes"); box.innerHTML = project.takes.length ? "" : "<span class='status'>No takes yet.</span>";
    for (const take of project.takes) {
      const row = document.createElement("div"); row.className = "row";
      row.innerHTML = `<span>${take.selected ? "●" : "○"} ${take.name} (${take.duration.toFixed(1)}s)</span>
        <button class="btn ghost" data-take-sel="${take.id}">Select</button>
        <button class="btn ghost" data-take-add="${take.id}">Add to selected track</button>
        <button class="btn ghost" data-take-del="${take.id}">Delete</button>`;
      box.appendChild(row);
    }
  }

  $("dawTimeline").addEventListener("click", (e) => {
    const t = e.target;
    const find = (id) => project.tracks.find((x) => x.id === id);
    if (t.dataset.sel) { selectedTrack = t.dataset.sel; renderFx(); }
    if (t.dataset.mute) { const tr = find(t.dataset.mute); tr.mute = !tr.mute; render(); }
    if (t.dataset.solo) { const tr = find(t.dataset.solo); tr.solo = !tr.solo; render(); }
  });
  $("dawTimeline").addEventListener("input", (e) => {
    const t = e.target, find = (id) => project.tracks.find((x) => x.id === id);
    if (t.dataset.vol) find(t.dataset.vol).volume = +t.value;
    if (t.dataset.pan) find(t.dataset.pan).pan = +t.value;
  });
  $("dawTakes").addEventListener("click", (e) => {
    const t = e.target;
    if (t.dataset.takeSel) { selectTake(project, t.dataset.takeSel); renderTakes(); }
    if (t.dataset.takeDel) { buffers.delete(t.dataset.takeDel); removeTake(project, t.dataset.takeDel); render(); }
    if (t.dataset.takeAdd) {
      const take = project.takes.find((x) => x.id === t.dataset.takeAdd);
      addClip(project, selectedTrack, { name: take.name, start: projectDuration(project),
        duration: take.duration, takeId: take.id });
      render(); status(`${take.name} added to timeline.`);
    }
  });
  for (const k of ["reverb", "delay", "eqLow", "eqMid", "eqHigh", "comp"]) {
    $(`dawFx-${k}`)?.addEventListener("input", (e) => {
      const track = project.tracks.find((t) => t.id === selectedTrack);
      if (track) track.fx[k] = +e.target.value;
    });
  }
  $("dawPreset").addEventListener("change", (e) => {
    const track = project.tracks.find((t) => t.id === selectedTrack);
    if (track && e.target.value) { applyPreset(track, e.target.value); renderFx(); }
  });
  $("dawPlay").addEventListener("click", play);
  $("dawStop").addEventListener("click", stop);
  $("dawLoop").addEventListener("change", (e) => { project.loop = e.target.checked; });
  $("dawAddTrack").addEventListener("click", () => {
    const tr = createTrack(`Track ${project.tracks.length + 1}`);
    project.tracks.push(tr); selectedTrack = tr.id; render();
  });
  $("dawExportMix").addEventListener("click", async () => {
    if (!project.clips.length) return status("Export ke liye pehle clip add karo.");
    download(await renderWav(), "vocals-daw-mix.wav"); status("Mix WAV exported.");
  });
  $("dawExportStems").addEventListener("click", async () => {
    if (!project.clips.length) return status("Stems ke liye pehle clip add karo.");
    for (const track of project.tracks) {
      if (!project.clips.some((c) => c.trackId === track.id)) continue;
      download(await renderWav(track.id), `stem-${track.name.toLowerCase().replace(/\W+/g, "-")}.wav`);
    }
    status("Stems exported (ek WAV per track).");
  });
  $("dawUpload").addEventListener("change", async (e) => {
    const file = e.target.files[0]; if (!file) return;
    const buffer = await ctx().decodeAudioData(await file.arrayBuffer());
    const take = addTake(project, { name: file.name.replace(/\.[^.]+$/, ""), duration: buffer.duration });
    buffers.set(take.id, buffer);
    addClip(project, selectedTrack, { name: take.name, start: projectDuration(project),
      duration: buffer.duration, takeId: take.id });
    render(); status(`${file.name} timeline par add ho gaya.`);
  });
  let recorder = null, chunks = [];
  $("dawRecord").addEventListener("click", async () => {
    if (recorder?.state === "recording") { recorder.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks = []; recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        $("dawRecord").textContent = "● Record take";
        const blob = new Blob(chunks, { type: recorder.mimeType });
        const buffer = await ctx().decodeAudioData(await blob.arrayBuffer());
        const take = addTake(project, { duration: buffer.duration });
        buffers.set(take.id, buffer);
        addClip(project, selectedTrack, { name: take.name, start: projectDuration(project),
          duration: buffer.duration, takeId: take.id });
        render(); status(`${take.name} recorded (${buffer.duration.toFixed(1)}s) aur timeline par hai.`);
      };
      recorder.start(); $("dawRecord").textContent = "■ Stop recording";
      status("Recording… apni awaaz hi record karo, permission wali.");
    } catch { status("Mic permission nahi mili — browser settings me allow karo."); }
  });
  render();
}
