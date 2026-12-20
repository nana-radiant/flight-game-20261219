// Synthesized WebAudio: radial engine hum tied to throttle, slipstream
// wind, ring chimes, touchdown thud and a little success arpeggio.
// No audio files, nothing fetched.
export class Sound {
  constructor() {
    this.ctx = null; this.muted = false;
    this.engineOsc = null; this.engineGain = null;
    this.windGain = null; this.windFilter = null;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 420;
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = "sawtooth";
    this.engineOsc2 = ctx.createOscillator(); this.engineOsc2.type = "square";
    const g2 = ctx.createGain(); g2.gain.value = 0.4;
    this.engineOsc.connect(lp); this.engineOsc2.connect(g2); g2.connect(lp);
    lp.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();

    // Wind: looped filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass"; this.windFilter.frequency.value = 700; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    src.connect(this.windFilter); this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    src.start();
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
  }
  update(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 42 + throttle * 78 : 0;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 1.5, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.035 + throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.16, speed / 620) : 0, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(420 + speed * 9, t, 0.2);
  }
  tone(freq, dur, type = "sine", gain = 0.16, delay = 0, slide = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  ring(accuracy) {
    const base = 660 + accuracy * 330;
    this.tone(base, 0.5, "sine", 0.18);
    this.tone(base * 1.5, 0.65, "sine", 0.12, 0.07);
    this.tone(base * 2, 0.8, "triangle", 0.07, 0.14);
  }
  thud(hard = false) {
    this.tone(hard ? 55 : 78, hard ? 0.7 : 0.35, "sine", hard ? 0.4 : 0.22, 0, -30);
    if (hard) this.tone(180, 0.5, "sawtooth", 0.1, 0.02, -140);
  }
  splash() { this.tone(300, 0.4, "triangle", 0.1, 0, -180); }
  warn() { this.tone(880, 0.14, "square", 0.05); }
  click() { this.tone(520, 0.07, "triangle", 0.08); }
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.7, "triangle", 0.15, i * 0.13));
    this.tone(1319, 1.1, "sine", 0.1, 0.55);
  }
  sad() {
    [392, 370, 349, 311].forEach((f, i) => this.tone(f, 0.55, "triangle", 0.12, i * 0.17));
  }
}
