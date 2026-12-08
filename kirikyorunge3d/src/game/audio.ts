import { settings } from './store';

// Tamamen sentezlenmiş (WebAudio) özgün ses ve uyarlanabilir müzik sistemi.
export type SfxName =
  | 'bolt' | 'heavy' | 'laser' | 'missile' | 'sonic' | 'emp' | 'rail' | 'zap' | 'plasma' | 'grav'
  | 'hit' | 'crit' | 'explode' | 'bigExplode' | 'transform' | 'lock' | 'warn' | 'missileWarn' | 'ui' | 'ok'
  | 'ability' | 'shield' | 'boost' | 'land' | 'crash' | 'pickup' | 'dash' | 'jet' | 'enemyShot' | 'telegraph' | 'lowBoost' | 'slam' | 'radio' | 'flare';

export type MusicState = 'menu' | 'explore' | 'flight' | 'combat' | 'boss';

class AudioSys {
  ctx: AudioContext | null = null;
  master!: GainNode; sfxG!: GainNode; musicG!: GainNode;
  noiseBuf!: AudioBuffer;
  eng: { o1: OscillatorNode; o2: OscillatorNode; n: AudioBufferSourceNode; g: GainNode; f: BiquadFilterNode; ng: GainNode } | null = null;
  pad: { g: GainNode; oscs: OscillatorNode[]; f: BiquadFilterNode } | null = null;
  pulseG: GainNode | null = null;
  state: MusicState = 'menu';
  step = 0;
  timer: ReturnType<typeof setInterval> | null = null;
  lastPlay: Record<string, number> = {};

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.connect(c.destination);
    this.sfxG = c.createGain(); this.sfxG.connect(this.master);
    this.musicG = c.createGain(); this.musicG.connect(this.master);
    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.startMusic();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = settings.master;
    this.sfxG.gain.value = settings.sfx;
    this.musicG.gain.value = settings.music * 0.55;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0, delay = 0, pan = 0, gainMul = 1) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(); const g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * gainMul, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    if (pan !== 0 && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.sfxG); } else g.connect(this.sfxG);
    o.start(t); o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, slide = 0, type: BiquadFilterType = 'lowpass', delay = 0, pan = 0, gainMul = 1) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if (slide) f.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol * gainMul, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g);
    if (pan !== 0 && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.sfxG); } else g.connect(this.sfxG);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  /** vol: 0..1 mesafe/şiddet, pan: -1..1 yön */
  play(name: SfxName, vol = 1, pan = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const minGap = name === 'bolt' || name === 'hit' || name === 'enemyShot' || name === 'zap' ? 0.035 : 0.02;
    if (now - (this.lastPlay[name] || 0) < minGap) return;
    this.lastPlay[name] = now;
    const v = Math.max(0, Math.min(1.2, vol));
    if (v < 0.02) return;
    const T = (f: number, d: number, ty: OscillatorType, vo: number, sl = 0, de = 0) => this.tone(f, d, ty, vo * v, sl, de, pan);
    const N = (d: number, vo: number, f: number, sl = 0, ty: BiquadFilterType = 'lowpass', de = 0) => this.noise(d, vo * v, f, sl, ty, de, pan);
    switch (name) {
      case 'bolt': T(880, 0.12, 'square', 0.12, 220); N(0.06, 0.1, 5000, 1200, 'highpass'); break;
      case 'heavy': T(140, 0.16, 'sawtooth', 0.2, 60); N(0.12, 0.18, 1800, 300); break;
      case 'laser': T(1800, 0.25, 'sine', 0.16, 300); T(2400, 0.2, 'triangle', 0.08, 500); break;
      case 'missile': N(0.45, 0.2, 2500, 400, 'bandpass'); T(200, 0.3, 'sawtooth', 0.1, 90); break;
      case 'sonic': T(160, 0.28, 'sine', 0.3, 40); N(0.2, 0.15, 900, 200); break;
      case 'emp': T(600, 0.3, 'sine', 0.15, 1400); T(300, 0.3, 'square', 0.06, 900); break;
      case 'rail': T(90, 0.5, 'sawtooth', 0.3, 30); N(0.4, 0.3, 6000, 300, 'bandpass'); T(3000, 0.12, 'sine', 0.12, 400); break;
      case 'zap': N(0.1, 0.18, 4000, 800, 'bandpass'); T(1200, 0.1, 'sawtooth', 0.08, 300); break;
      case 'plasma': T(300, 0.2, 'sawtooth', 0.14, 120); N(0.15, 0.12, 2000, 500); break;
      case 'grav': T(120, 0.5, 'sine', 0.25, 400); T(80, 0.5, 'triangle', 0.2, 200); break;
      case 'hit': T(300, 0.05, 'square', 0.09, 120); N(0.05, 0.12, 3000, 800, 'bandpass'); break;
      case 'crit': T(1400, 0.08, 'triangle', 0.15, 700); T(700, 0.12, 'square', 0.1, 300); break;
      case 'explode': N(0.5, 0.45, 1400, 100); T(90, 0.4, 'sine', 0.35, 30); break;
      case 'bigExplode': N(1.4, 0.7, 1000, 60); T(60, 1.0, 'sine', 0.5, 22); N(0.6, 0.3, 4000, 300, 'bandpass'); break;
      case 'transform':
        T(120, 0.15, 'square', 0.18, 60); N(0.25, 0.18, 4000, 400, 'bandpass');
        T(300, 0.1, 'square', 0.14, 100, 0.12); N(0.1, 0.2, 2000, 300, 'bandpass', 0.2);
        T(200, 0.12, 'sawtooth', 0.15, 80, 0.36); N(0.3, 0.2, 3000, 300, 'bandpass', 0.5);
        T(520, 0.08, 'square', 0.12, 200, 0.72); T(90, 0.2, 'sine', 0.3, 40, 0.85); break;
      case 'lock': T(1200, 0.07, 'square', 0.1); T(1200, 0.07, 'square', 0.1, 0, 0.12); break;
      case 'warn': T(700, 0.12, 'sawtooth', 0.14); T(520, 0.12, 'sawtooth', 0.14, 0, 0.14); break;
      case 'missileWarn': T(1500, 0.06, 'square', 0.14); T(1500, 0.06, 'square', 0.14, 0, 0.09); break;
      case 'ui': T(900, 0.05, 'triangle', 0.08, 1300); break;
      case 'ok': T(600, 0.08, 'triangle', 0.1); T(900, 0.12, 'triangle', 0.1, 0, 0.08); break;
      case 'ability': T(300, 0.3, 'sawtooth', 0.14, 900); N(0.3, 0.12, 3000, 800, 'bandpass'); break;
      case 'shield': T(200, 0.4, 'sine', 0.2, 480); T(400, 0.4, 'triangle', 0.1, 800); break;
      case 'boost': N(0.7, 0.4, 600, 2800, 'bandpass'); T(80, 0.6, 'sawtooth', 0.15, 200); break;
      case 'land': N(0.3, 0.3, 700, 120); T(70, 0.25, 'sine', 0.3, 40); break;
      case 'crash': N(0.5, 0.5, 1500, 100); T(100, 0.35, 'sawtooth', 0.3, 40); break;
      case 'pickup': T(800, 0.1, 'triangle', 0.12); T(1200, 0.1, 'triangle', 0.12, 0, 0.08); T(1600, 0.18, 'triangle', 0.12, 0, 0.16); break;
      case 'dash': N(0.2, 0.3, 1500, 4000, 'bandpass'); break;
      case 'jet': N(0.12, 0.1, 1200, 600, 'bandpass'); break;
      case 'enemyShot': T(500, 0.1, 'square', 0.07, 150); break;
      case 'telegraph': T(260, 0.2, 'sawtooth', 0.12, 700); break;
      case 'lowBoost': T(420, 0.08, 'square', 0.1); break;
      case 'slam': N(0.5, 0.5, 600, 60); T(55, 0.5, 'sine', 0.55, 25); break;
      case 'radio': T(1800, 0.04, 'square', 0.04); T(1400, 0.04, 'square', 0.04, 0, 0.06); break;
      case 'flare': N(0.4, 0.2, 5000, 1500, 'highpass'); break;
    }
  }

  // ---- Motor sesi ----
  engineStart() {
    const c = this.ctx; if (!c || this.eng) return;
    const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 60;
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 90;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    const g = c.createGain(); g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.sfxG);
    const n = c.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900;
    const ng = c.createGain(); ng.gain.value = 0;
    n.connect(nf); nf.connect(ng); ng.connect(this.sfxG);
    o1.start(); o2.start(); n.start();
    this.eng = { o1, o2, n, g, f, ng };
  }
  engineUpdate(active: boolean, speed01: number, boost: boolean, mass: number) {
    if (!this.ctx) return;
    if (!this.eng) this.engineStart();
    const e = this.eng!; const t = this.ctx.currentTime;
    const base = 55 / Math.sqrt(mass) + speed01 * 70 + (boost ? 50 : 0);
    e.o1.frequency.setTargetAtTime(base, t, 0.1);
    e.o2.frequency.setTargetAtTime(base * 1.5, t, 0.1);
    e.f.frequency.setTargetAtTime(300 + speed01 * 900 + (boost ? 900 : 0), t, 0.1);
    e.g.gain.setTargetAtTime(active ? 0.05 + speed01 * 0.05 : 0, t, 0.15);
    e.ng.gain.setTargetAtTime(active ? 0.02 + speed01 * 0.08 + (boost ? 0.12 : 0) : 0, t, 0.1);
  }

  // ---- Uyarlanabilir müzik ----
  private startMusic() {
    const c = this.ctx!;
    const g = c.createGain(); g.gain.value = 0.5; g.connect(this.musicG);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; f.connect(g);
    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < 4; i++) {
      const o = c.createOscillator(); o.type = i % 2 ? 'sawtooth' : 'triangle'; o.frequency.value = 110; o.detune.value = (i - 1.5) * 7;
      const og = c.createGain(); og.gain.value = 0.18; o.connect(og); og.connect(f); o.start(); oscs.push(o);
    }
    this.pad = { g, oscs, f };
    const pg = c.createGain(); pg.gain.value = 0; pg.connect(this.musicG); this.pulseG = pg;
    this.timer = setInterval(() => this.tick(), 140);
  }

  private tick() {
    const c = this.ctx; if (!c || !this.pad || !this.pulseG) return;
    const roots = [55, 55, 49, 41.2, 55, 61.7, 49, 46.2];
    const s = this.step++;
    const bar = Math.floor(s / 16) % roots.length;
    const root = roots[bar];
    const t = c.currentTime;
    const intensity = this.state === 'boss' ? 1 : this.state === 'combat' ? 0.75 : this.state === 'flight' ? 0.4 : this.state === 'explore' ? 0.2 : 0.15;
    if (s % 16 === 0) {
      const chord = [root * 2, root * 3, root * 4, root * 5.04];
      this.pad.oscs.forEach((o, i) => o.frequency.setTargetAtTime(chord[i], t, 0.8));
      this.pad.f.frequency.setTargetAtTime(500 + intensity * 1800, t, 1.2);
    }
    // vuruş
    const pulse = (freq: number, dur: number, vol: number, type: OscillatorType) => {
      const o = c.createOscillator(); const g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.5, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.pulseG!); o.start(t); o.stop(t + dur + 0.02);
    };
    if (intensity >= 0.4) {
      if (s % 4 === 0) pulse(root * 1.0, 0.3, 0.5 * intensity, 'sine');
      if (intensity >= 0.7 && s % 2 === 1) pulse(root * 4, 0.1, 0.1, 'square');
      if (intensity >= 0.7 && s % 8 === 4) pulse(root * 2, 0.35, 0.25, 'sawtooth');
      if (this.state === 'boss' && s % 4 === 2) pulse(root * 6, 0.08, 0.1, 'square');
    }
    this.pad.g.gain.setTargetAtTime(0.35 + (this.state === 'menu' ? 0.2 : 0), t, 0.5);
  }

  setMusic(s: MusicState) { this.state = s; }
}

export const audio = new AudioSys();

/** Dünya konumundan ses şiddeti ve pan hesabı için yardımcı */
export function spatial(dx: number, dy: number, dz: number, rx: number, rz: number, maxDist = 400) {
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const vol = Math.max(0, 1 - d / maxDist);
  const side = (dx * rx + dz * rz) / (d || 1);
  return { vol: vol * vol, pan: Math.max(-1, Math.min(1, side)) };
}
