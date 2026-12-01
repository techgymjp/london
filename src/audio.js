// Tiny WebAudio synth: engine, road noise, bell, doors, horn, thumps, branches, rain.
export class Audio {
  constructor() { this.ctx = null; this.muted = false; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.7; this.master.connect(c.destination);
    // engine: two detuned saws through a lowpass
    this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 300;
    this.engG = c.createGain(); this.engG.gain.value = 0.0;
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth'; this.o2 = c.createOscillator(); this.o2.type = 'sawtooth';
    this.o1.connect(this.engF); this.o2.connect(this.engF); this.engF.connect(this.engG); this.engG.connect(this.master);
    this.o1.start(); this.o2.start();
    // noise buffer
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    this.noiseBuf = nb;
    const wb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), wd = wb.getChannelData(0); for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.white = wb;
    this.road = c.createBufferSource(); this.road.buffer = nb; this.road.loop = true;
    this.roadG = c.createGain(); this.roadG.gain.value = 0; this.road.connect(this.roadG); this.roadG.connect(this.master); this.road.start();
    this.rainS = c.createBufferSource(); this.rainS.buffer = wb; this.rainS.loop = true;
    const rf = c.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 2500;
    this.rainG = c.createGain(); this.rainG.gain.value = 0; this.rainS.connect(rf); rf.connect(this.rainG); this.rainG.connect(this.master); this.rainS.start();
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.7; }
  engine(load, throttle, rain) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const f = 38 + load * 70 + (throttle ? 10 : 0);
    this.o1.frequency.setTargetAtTime(f, t, 0.15); this.o2.frequency.setTargetAtTime(f * 1.51, t, 0.15);
    this.engF.frequency.setTargetAtTime(180 + load * 500 + (throttle ? 250 : 0), t, 0.2);
    this.engG.gain.setTargetAtTime(0.05 + (throttle ? 0.06 : 0.02) + load * 0.05, t, 0.2);
    this.roadG.gain.setTargetAtTime(load * 0.18 + (rain ? 0.05 : 0), t, 0.3);
    this.rainG.gain.setTargetAtTime(rain ? 0.05 : 0, t, 1);
  }
  tone(freq, dur, type = 'sine', vol = 0.3, when = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, freq, q, vol, type = 'bandpass', when = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + when;
    const s = c.createBufferSource(); s.buffer = this.white; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + 0.05);
  }
  bell() { this.tone(1318, 1.2, 'sine', 0.25); this.tone(2637, 0.6, 'sine', 0.08); this.tone(1975, 0.9, 'sine', 0.06); }
  doors() { this.noise(0.9, 1800, 0.7, 0.25); this.tone(660, 0.12, 'square', 0.04); this.tone(660, 0.12, 'square', 0.04, 0.25); }
  horn(delay = 0) { this.tone(392, 0.45, 'square', 0.08, delay); this.tone(494, 0.45, 'square', 0.06, delay); }
  thump(v = 1) { this.tone(60, 0.35, 'sine', 0.5 * v); this.noise(0.2, 300, 1, 0.3 * v, 'lowpass'); }
  branch() { for (let i = 0; i < 6; i++) this.noise(0.12, 2500 + Math.random() * 3000, 2, 0.12, 'bandpass', i * 0.05); }
  gasp() { this.noise(0.3, 900, 3, 0.08); }
  chime() { this.tone(988, 0.9, 'sine', 0.22); this.tone(784, 1.2, 'sine', 0.22, 0.45); } // "ding-dong": boarding finished
  ding() { this.tone(1760, 0.25, 'sine', 0.15); }
}
