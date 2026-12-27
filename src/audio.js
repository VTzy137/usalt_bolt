// Toàn bộ âm thanh được tổng hợp bằng WebAudio, không cần file nào.

const FOOTFALL = {
  asphalt: [290, 2200, 0.11],
  track: [250, 1260, 0.085],
  grass: [185, 740, 0.06],
};

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  /** Phải gọi từ một thao tác của người dùng thì trình duyệt mới cho phát tiếng. */
  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 0.8;
    this.out.connect(ctx.destination);

    const n = ctx.sampleRate * 3;
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;

    // Tiếng khán đài: nhiễu lọc dải + dao động chậm cho cảm giác từng đợt.
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 0.55;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1700;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0.03;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.23;
    const depth = ctx.createGain();
    depth.gain.value = 0.012;
    lfo.connect(depth).connect(this.crowdGain.gain);
    lfo.start();
    src.connect(bp).connect(lp).connect(this.crowdGain).connect(this.out);
    src.start();

    // tiếng mưa: cùng nguồn nhiễu, chỉ giữ phần cao
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1900;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    src.connect(hp).connect(this.rainGain).connect(this.out);
  }

  /** mm: lượng mưa mỗi giờ. */
  rain(mm) {
    if (this.ctx) this.rainGain.gain.setTargetAtTime(mm < 0.05 ? 0 : Math.min(0.11, 0.012 + mm * 0.014), this.ctx.currentTime, 0.6);
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  suspend(on) {
    if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume();
  }

  crowd(level) {
    if (this.ctx) this.crowdGain.gain.setTargetAtTime(0.025 + level * 0.2, this.ctx.currentTime, 0.5);
  }

  tone(freq, dur, { type = 'sine', vol = 0.2, at = 0, to = null } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  burst(dur, { freq = 900, q = 0.8, vol = 0.3, type = 'bandpass', at = 0, pan = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g);
    if (pan && this.ctx.createStereoPanner) {
      const stereo = this.ctx.createStereoPanner();
      stereo.pan.value = pan;
      g.connect(stereo).connect(this.out);
    } else g.connect(this.out);
    s.start(t, Math.random() * 2);
    s.stop(t + dur + 0.02);
  }

  step(speed, surface, wet = 0, pan = 0, landing = false) {
    if (!this.ctx || this.muted) return;
    const [sole, grit, gain] = FOOTFALL[surface];
    const impact = 0.58 + Math.min(speed, 11) * 0.08 + (landing ? 0.65 : 0);
    const variation = 0.88 + Math.random() * 0.24;
    this.burst(landing ? 0.10 : 0.065, { freq: sole * variation, q: 0.82, vol: gain * impact, pan });
    this.burst(0.037, { freq: grit * variation, q: 0.65, vol: gain * 0.42 * impact, pan, at: 0.008 });
    if (wet > 0.13) this.burst(0.11, { freq: 3200 * variation, q: 0.64, vol: 0.065 * wet * impact, pan, at: 0.013 });
  }
  breath() { this.burst(0.32, { freq: 1500, q: 1.4, vol: 0.05 }); }
  coin() { this.tone(1180, 0.09, { type: 'triangle', vol: 0.12 }); this.tone(1760, 0.18, { type: 'triangle', vol: 0.12, at: 0.06 }); }
  drink() { [520, 660, 880].forEach((f, i) => this.tone(f, 0.16, { type: 'triangle', vol: 0.15, at: i * 0.07 })); }
  boost() { this.tone(220, 0.5, { type: 'sawtooth', vol: 0.09, to: 1100 }); this.burst(0.5, { freq: 2400, vol: 0.12 }); }
  jump() { this.burst(0.14, { freq: 700, vol: 0.12 }); }
  hit() { this.burst(0.2, { freq: 420, q: 0.6, vol: 0.5 }); this.tone(150, 0.2, { type: 'square', vol: 0.1, to: 70 }); }
  kick() { this.tone(170, 0.14, { vol: 0.4, to: 60 }); this.burst(0.05, { freq: 900, vol: 0.2 }); }
  beep(high) { this.tone(high ? 990 : 560, high ? 0.5 : 0.18, { type: 'square', vol: 0.07 }); }
  gun() { this.burst(0.45, { freq: 1100, q: 0.3, vol: 0.9 }); this.tone(130, 0.25, { vol: 0.4, to: 45 }); }
  fanfare(win) {
    const notes = win ? [523, 659, 784, 1047] : [440, 523, 587];
    notes.forEach((f, i) => this.tone(f, i === notes.length - 1 ? 0.8 : 0.2, { type: 'triangle', vol: 0.2, at: i * 0.15 }));
  }
  cheer() { this.burst(2.4, { freq: 900, q: 0.4, vol: 0.32 }); }
}
