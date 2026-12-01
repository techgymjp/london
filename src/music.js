// Procedurally arranged, pre-rendered BGM (public-domain melodies):
//  - menu:   Westminster Quarters chimes + hour bell over a soft string pad
//  - drive:  "London Bridge Is Falling Down" for brass band & music-hall piano
//  - clear:  short fanfare
// Everything is rendered to AudioBuffers with OfflineAudioContext before the game starts.
const SR = 44100;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const NOTE = (n) => { const m = /^([A-G])(#|b)?(-?\d)$/.exec(n); const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]]; return 12 * (+m[3] + 1) + base + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };

function makeNoise(ctx) { const b = ctx.createBuffer(1, SR, SR), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }

class Synth {
  constructor(ctx) {
    this.ctx = ctx; this.out = ctx.createGain(); this.out.gain.value = 0.9;
    // gentle room reverb via feedback delays
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3;
    this.out.connect(comp); comp.connect(ctx.destination);
    this.rev = ctx.createGain(); this.rev.gain.value = 0.22;
    for (const [dt, fb] of [[0.083, 0.45], [0.127, 0.4], [0.191, 0.35]]) {
      const d = ctx.createDelay(1); d.delayTime.value = dt; const g = ctx.createGain(); g.gain.value = fb; const lp = ctx.createBiquadFilter(); lp.frequency.value = 2800;
      this.rev.connect(d); d.connect(lp); lp.connect(g); g.connect(d); lp.connect(this.out);
    }
    this.noise = makeNoise(ctx);
  }
  env(g, t, a, peak, d, sus, r, end) {
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * sus), t + a + d);
    g.gain.setValueAtTime(Math.max(0.0001, peak * sus), end); g.gain.exponentialRampToValueAtTime(0.0001, end + r);
  }
  route(node, wet = 0.4) { node.connect(this.out); const w = this.ctx.createGain(); w.gain.value = wet; node.connect(w); w.connect(this.rev); }
  brass(t, dur, m, vol = 0.14, pan = 0) {
    const c = this.ctx, f = mtof(m), g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(f * 1.5, t); lp.frequency.linearRampToValueAtTime(f * 6, t + 0.06); lp.frequency.exponentialRampToValueAtTime(f * 3, t + 0.3);
    const vib = c.createOscillator(), vg = c.createGain(); vib.frequency.value = 5.2; vg.gain.value = f * 0.006; vib.connect(vg);
    for (const det of [0, 4]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; vg.connect(o.frequency); o.connect(lp); o.start(t); o.stop(t + dur + 0.3); }
    vib.start(t); vib.stop(t + dur + 0.3);
    lp.connect(g); this.env(g, t, 0.035, vol, 0.12, 0.75, 0.12, t + dur);
    const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); this.route(p, 0.35);
  }
  tuba(t, dur, m, vol = 0.15) {
    const c = this.ctx, f = mtof(m), g = c.createGain(), lp = c.createBiquadFilter(); lp.frequency.value = 380;
    for (const [type, k] of [['triangle', 1], ['sawtooth', 0.35]]) { const o = c.createOscillator(); o.type = type; o.frequency.value = f; const og = c.createGain(); og.gain.value = k; o.connect(og); og.connect(lp); o.start(t); o.stop(t + dur + 0.2); }
    lp.connect(g); this.env(g, t, 0.02, vol, 0.15, 0.55, 0.08, t + dur); this.route(g, 0.15);
  }
  piano(t, dur, m, vol = 0.07, pan = 0) { // honky-tonk: two slightly detuned strings
    const c = this.ctx, f = mtof(m), g = c.createGain(), lp = c.createBiquadFilter(); lp.frequency.value = 3200;
    for (const det of [-9, 9]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dur + 0.6); const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = f * 2; o2.detune.value = det; const g2 = c.createGain(); g2.gain.value = 0.12; o2.connect(g2); g2.connect(lp); o2.start(t); o2.stop(t + dur + 0.6); }
    lp.connect(g); this.env(g, t, 0.004, vol, 0.35, 0.25, 0.25, t + dur);
    const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); this.route(p, 0.3);
  }
  bell(t, m, vol = 0.12, decay = 3.5, pan = 0) {
    const c = this.ctx, f = mtof(m);
    const p = c.createStereoPanner(); p.pan.value = pan; this.route(p, 0.6);
    for (const [k, a, dk] of [[0.5, 0.5, 1.4], [1, 1, 1], [2, 0.5, 0.6], [2.4, 0.35, 0.5], [3.0, 0.25, 0.4], [4.2, 0.15, 0.3], [5.4, 0.1, 0.25]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * k; const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * a, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + decay * dk);
      o.connect(g); g.connect(p); o.start(t); o.stop(t + decay * dk + 0.05);
    }
  }
  pad(t, dur, notes, vol = 0.035) {
    const c = this.ctx, g = c.createGain(), lp = c.createBiquadFilter(); lp.frequency.value = 1400;
    for (const m of notes) for (const det of [-7, 7]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dur + 1.6); }
    lp.connect(g); this.env(g, t, 0.9, vol, 0.5, 0.85, 1.4, t + dur); this.route(g, 0.7);
  }
  drum(t, kind, vol) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(), g = c.createGain();
    if (kind === 'snare') { f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.7; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16); }
    else if (kind === 'hat') { f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04); }
    else { // bass drum
      const o = c.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12); const og = c.createGain(); og.gain.setValueAtTime(vol, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); o.connect(og); og.connect(this.out); o.start(t); o.stop(t + 0.3); return;
    }
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random() * 0.5); s.stop(t + 0.2);
  }
}

// ---------- compositions ----------
function westminster(syn, t0) {
  // Westminster Quarters (public domain, 1793) in E major: G#4 F#4 E4 B3 changes
  const ch = { 1: ['G#4', 'F#4', 'E4', 'B3'], 2: ['E4', 'G#4', 'F#4', 'B3'], 3: ['E4', 'F#4', 'G#4', 'E4'], 4: ['G#4', 'E4', 'F#4', 'B3'], 5: ['B3', 'F#4', 'G#4', 'E4'] };
  const seq = [2, 3, 4, 5]; const beat = 0.75; let t = t0;
  for (const k of seq) { ch[k].forEach((n, i) => syn.bell(t + i * beat, NOTE(n), 0.11, 4, (i - 1.5) * 0.15)); t += 4 * beat + 0.9; }
  t += 0.8;
  for (let i = 0; i < 3; i++) { syn.bell(t, NOTE('E2'), 0.22, 7); t += 2.6; } // Big Ben strikes
  return t;
}
function renderMenu() {
  const len = 44;
  const ctx = new OfflineAudioContext(2, SR * len, SR), syn = new Synth(ctx);
  // soft string pad E major progression under the chimes
  const prog = [['E3', 'B3', 'G#4'], ['C#3', 'G#3', 'E4'], ['A2', 'E3', 'C#4'], ['B2', 'F#3', 'D#4'], ['E3', 'B3', 'G#4'], ['A2', 'E3', 'C#4'], ['F#2', 'C#3', 'A3'], ['B2', 'F#3', 'D#4']];
  prog.forEach((c, i) => syn.pad(i * 5.4, 5.2, c.map(NOTE)));
  westminster(syn, 0.6);
  // a gentle music-box answer phrase
  const mb = ['B4', 'G#4', 'E4', 'F#4', 'G#4', 'A4', 'G#4', 'F#4', 'E4', 'C#5', 'B4', 'G#4', 'F#4', 'E4', 'F#4', 'E4'];
  mb.forEach((n, i) => syn.bell(27 + i * 0.6, NOTE(n) + 12, 0.04, 1.4, 0.2));
  return ctx.startRendering();
}
function renderDrive() {
  const bpm = 138, b = 60 / bpm;
  // London Bridge Is Falling Down (traditional) in F major. [note, beats]
  const A = [['C5', 1.5], ['D5', .5], ['C5', 1], ['Bb4', 1], ['A4', 1], ['Bb4', 1], ['C5', 2], ['G4', 1], ['A4', 1], ['Bb4', 2], ['A4', 1], ['Bb4', 1], ['C5', 2],
    ['C5', 1.5], ['D5', .5], ['C5', 1], ['Bb4', 1], ['A4', 1], ['Bb4', 1], ['C5', 2], ['G4', 2], ['C5', 2], ['A4', 1], ['F4', 3]];
  const chordsA = ['F', 'F', 'C7', 'F', 'F', 'F', 'C7', 'F'];
  // original bridge section (music-hall style)
  const B = [['A4', 1], ['C5', 1], ['F5', 1], ['E5', 1], ['D5', 1.5], ['C5', .5], ['Bb4', 2], ['G4', 1], ['Bb4', 1], ['E5', 1], ['D5', 1], ['C5', 3], ['R', 1],
    ['A4', 1], ['C5', 1], ['F5', 1], ['G5', 1], ['A5', 1.5], ['G5', .5], ['F5', 1], ['D5', 1], ['C5', 1], ['Bb4', 1], ['A4', 1], ['G4', 1], ['F4', 3], ['R', 1]];
  const chordsB = ['F', 'Bb', 'C7', 'F', 'F', 'Dm', 'Gm', 'C7'];
  const CH = { F: ['F2', 'C3', ['A3', 'C4', 'F4']], C7: ['C2', 'G2', ['Bb3', 'C4', 'E4']], Bb: ['Bb1', 'F2', ['Bb3', 'D4', 'F4']], Dm: ['D2', 'A2', ['A3', 'D4', 'F4']], Gm: ['G1', 'D2', ['Bb3', 'D4', 'G4']] };
  const form = [['A', 0], ['A', 1], ['B', 0], ['A', 2]];
  const bars = form.length * 8; const len = bars * 4 * b + 2.5;
  const ctx = new OfflineAudioContext(2, Math.ceil(SR * len), SR), syn = new Synth(ctx);
  let t = 0;
  const swing = (beatPos) => (beatPos % 1 > 0.4 ? b * 0.12 : 0);
  for (const [sec, variant] of form) {
    const mel = sec === 'A' ? A : B, chords = sec === 'A' ? chordsA : chordsB;
    // accompaniment: oom-pah
    chords.forEach((cn, bar) => {
      const [root, fifth, triad] = CH[cn]; const tb = t + bar * 4 * b;
      syn.tuba(tb, b * 0.85, NOTE(root)); syn.tuba(tb + 2 * b, b * 0.85, NOTE(fifth));
      for (const k of [1, 3]) for (const n of triad) syn.piano(tb + k * b, b * 0.5, NOTE(n), 0.045, -0.3);
      syn.drum(tb, 'kick', 0.22); syn.drum(tb + 2 * b, 'kick', 0.15);
      syn.drum(tb + b, 'snare', 0.13); syn.drum(tb + 3 * b, 'snare', 0.13);
      for (let e = 0; e < 8; e++) syn.drum(tb + e * b / 2 + (e % 2 ? b * 0.12 : 0), 'hat', 0.03);
    });
    // melody
    let pos = 0;
    for (const [n, d] of mel) {
      if (n !== 'R') {
        const st = t + pos * b + swing(pos);
        const m = NOTE(n);
        if (variant === 1) { syn.piano(st, d * b * 0.9, m + 12, 0.07, 0.25); syn.piano(st, d * b * 0.9, m, 0.05, 0.25); }
        else { syn.brass(st, d * b * 0.92, m, 0.12, 0.15); if (variant === 2) syn.brass(st, d * b * 0.92, m - 4, 0.07, -0.2); }
        if (sec === 'B') syn.brass(st, d * b * 0.9, m - 12, 0.05, -0.25);
      }
      pos += d;
    }
    t += 32 * b;
  }
  // ending chord
  for (const n of ['F3', 'A3', 'C4', 'F4']) syn.brass(t, 1.6, NOTE(n), 0.07);
  syn.tuba(t, 1.6, NOTE('F2'));
  return ctx.startRendering();
}
function renderFanfare() {
  const ctx = new OfflineAudioContext(2, SR * 5, SR), syn = new Synth(ctx), b = 0.16;
  const f = [['C5', 1], ['C5', 1], ['C5', 1], ['F5', 3], ['C5', 1], ['F5', 1], ['A5', 6]]; let t = 0.1;
  for (const [n, d] of f) { syn.brass(t, d * b * 0.9, NOTE(n), 0.13); syn.brass(t, d * b * 0.9, NOTE(n) - 5, 0.07, 0.3); t += d * b; }
  for (const n of ['F3', 'C4', 'F4', 'A4']) syn.brass(t, 1.8, NOTE(n), 0.06); syn.tuba(t, 1.8, NOTE('F2')); syn.drum(t, 'kick', 0.4);
  return ctx.startRendering();
}

export const RENDERERS = { menu: renderMenu, drive: renderDrive, clear: renderFanfare };
// loop regions (seconds) so the drive track loops musically without its ending chord
const LOOPS = { drive: [0, 4 * 32 * 60 / 138] };

export class Music {
  constructor() { this.buffers = {}; this.ready = false; this.current = null; this.ctx = null; this.vol = 0.55; }
  // Loads pre-rendered MP3s (audio/bgm-*.mp3); falls back to rendering in the browser.
  async load(onProgress) {
    const names = Object.keys(RENDERERS);
    const dec = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, SR);
    let done = 0;
    await Promise.all(names.map(async (k) => {
      try {
        const r = await fetch(`audio/bgm-${k}.mp3`); if (!r.ok) throw new Error(r.status);
        const ab = await r.arrayBuffer();
        this.buffers[k] = await new Promise((res, rej) => { const p = dec.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
      } catch (e) { this.buffers[k] = await RENDERERS[k](); }
      done++; onProgress?.(done / names.length);
    }));
    this.ready = true;
  }
  attach(ctx, dest) { this.ctx = ctx; this.dest = dest; this.bus = ctx.createGain(); this.bus.gain.value = this.vol; this.bus.connect(dest); }
  play(name, { loop = true, fade = 1.2, volume = 1 } = {}) {
    if (!this.ctx || !this.buffers[name]) return;
    if (this.current?.name === name) { this.current.g.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.5); return; }
    this.stop(fade);
    const s = this.ctx.createBufferSource(); s.buffer = this.buffers[name]; s.loop = loop;
    if (loop && LOOPS[name]) { s.loopStart = LOOPS[name][0]; s.loopEnd = Math.min(LOOPS[name][1], s.buffer.duration); }
    const g = this.ctx.createGain(); g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(volume, this.ctx.currentTime + fade);
    s.connect(g); g.connect(this.bus); s.start();
    this.current = { name, s, g };
  }
  setVolume(v) { this.current?.g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.4); }
  stop(fade = 1) {
    if (!this.current) return; const { s, g } = this.current; const t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t); g.gain.exponentialRampToValueAtTime(0.0001, t + fade); s.stop(t + fade + 0.05);
    this.current = null;
  }
  setEnabled(on) { if (this.bus) this.bus.gain.value = on ? this.vol : 0; }
}
