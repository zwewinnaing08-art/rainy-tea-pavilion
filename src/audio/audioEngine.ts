/** Procedural Web Audio synthesizer: rain, kettle simmer, guqin pentatonic, ceramic cup toast, chime, cat purr. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private rainGain: GainNode | null = null;
  private guqinTimer = 2.4;
  enabled = false;

  private ensureContext(): boolean {
    if (this.ctx) return true;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      data[i] = (b0 + b1 + b2 + w * 0.075) * 0.65;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1120;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    src.connect(lp);
    lp.connect(this.rainGain);
    this.rainGain.connect(this.ctx.destination);
    src.start();
    return true;
  }

  toggle(rainLevel: number): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) {
      if (this.ensureContext() && this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      this.setRainLevel(rainLevel);
      this.playChime(587.33, 0.06, 1.3);
    } else if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.16);
    }
    return this.enabled;
  }

  setRainLevel(rainLevel: number): void {
    if (!this.enabled || !this.rainGain || !this.ctx) return;
    const vol = rainLevel > 0.02 ? 0.03 + rainLevel * 0.15 : 0.012;
    this.rainGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.45);
  }

  playPluck(): void {
    if (!this.enabled || !this.ctx) return;
    const scale = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25];
    const freq = scale[Math.floor(Math.random() * scale.length)];
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const harm = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const hg = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    harm.type = 'sine';
    harm.frequency.setValueAtTime(freq * 2, t);
    hg.gain.value = 0.22;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.055, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    osc.connect(g);
    harm.connect(hg);
    hg.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    harm.start(t);
    osc.stop(t + 2.5);
    harm.stop(t + 2.5);
  }

  playPlop(high = false): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(high ? 540 : 280, t);
    o.frequency.exponentialRampToValueAtTime(high ? 230 : 120, t + 0.12);
    g.gain.setValueAtTime(0.085, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.15);
  }

  playChime(freq = 880, vol = 0.06, dur = 1.0): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    [1, 2.02].forEach((mult, i) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq * mult, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol / (i + 1), t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur / (i + 0.85));
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.08);
    });
  }

  /** Delicate ceramic teacup clink for dual-guest toast_tea interactions! */
  playCupToast(): void {
    if (!this.enabled || !this.ctx) return;
    this.playChime(1480, 0.055, 0.45);
    setTimeout(() => this.playChime(1760, 0.035, 0.65), 85);
  }

  playCatPurr(): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(510, t);
    o.frequency.exponentialRampToValueAtTime(750, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(480, t + 0.24);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.28);
  }

  playPourTick(): void {
    if (!this.enabled || !this.ctx || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1400 + Math.random() * 480;
    f.Q.value = 3;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.025, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    src.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    src.start(t, Math.random() * 1.2, 0.09);
  }

  tick(dt: number): void {
    if (!this.enabled) return;
    this.guqinTimer -= dt;
    if (this.guqinTimer <= 0) {
      this.playPluck();
      this.guqinTimer = 3.6 + Math.random() * 4.5;
    }
  }
}
