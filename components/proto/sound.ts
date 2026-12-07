/**
 * Opt-in micro-sound. Everything is synthesised with Web Audio (no files), muted by default,
 * and very quiet. `enabled` is remembered in localStorage.
 */
let ctx: AudioContext | null = null;
let enabled = false;
const KEY = "dk-sound";

const ac = () => {
  if (!ctx) {
    const C = window.AudioContext || (window as any).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
};

export const sound = {
  init() {
    try {
      enabled = localStorage.getItem(KEY) === "1";
    } catch {}
    return enabled;
  },
  get on() {
    return enabled;
  },
  set(on: boolean) {
    enabled = on;
    try {
      localStorage.setItem(KEY, on ? "1" : "0");
    } catch {}
    if (on) this.swell(true);
  },

  /** A soft mechanical click: a few ms of band-passed noise. */
  tick(pitch = 1) {
    if (!enabled) return;
    const a = ac();
    if (!a) return;
    const len = Math.floor(a.sampleRate * 0.03);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6);
    const src = a.createBufferSource();
    src.buffer = buf;
    const bp = a.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2400 * pitch;
    bp.Q.value = 3;
    const g = a.createGain();
    g.gain.value = 0.18;
    src.connect(bp).connect(g).connect(a.destination);
    src.start();
  },

  /** A faint harmonic swell, brighter going to paper, darker going to studio. */
  swell(bright: boolean) {
    if (!enabled) return;
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    const root = bright ? 392 : 261.6;
    [1, 1.5, 2].forEach((m, i) => {
      const o = a.createOscillator();
      o.type = "sine";
      o.frequency.value = root * m;
      const g = a.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.028 / (i + 1), t + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + 1.7);
    });
  },

  /** A low, short thump for opening a section. */
  thump() {
    if (!enabled) return;
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    const o = a.createOscillator();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.18);
    const g = a.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 0.25);
  },

  /** Two bright notes, for "copied". */
  chime() {
    if (!enabled) return;
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    [880, 1318.5].forEach((f, i) => {
      const o = a.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      const g = a.createGain();
      const s = t + i * 0.07;
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.05, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.4);
      o.connect(g).connect(a.destination);
      o.start(s);
      o.stop(s + 0.45);
    });
  },
};
