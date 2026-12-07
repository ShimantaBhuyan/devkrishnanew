import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { akkurat } from "../../lib/fonts";
import { experience } from "../../data/experience";
import { skills } from "../../data/skills";
import { labProjects } from "./content";

/**
 * The prototype's centerpiece: ~15k particles that take a different *physical state* per section.
 *
 *   portrait  the line-art portrait (home)
 *   work      a crisp architectural timeline: one dot-lattice block per role, on a year axis
 *   lab       floating wireframe cards that tilt with cursor velocity
 *   toolbox   a slowly turning constellation: skill groups, their tools, and the links between them
 *   contact   everything slows into a warm focal point that breathes
 *
 * Every particle follows a target: lerp(anchor A, anchor B, f) + rotate(anchor A) · (u, v) · scale.
 * Anchors move each frame (cards bob, the constellation turns, rings orbit), and the particles
 * spring after them, so states morph into each other instead of cutting.
 *
 * `stage` says where the shape lives: "hero" (right half of the home page) or "panel"
 * (the header strip of an open section), which is how a hovered shape becomes the section header.
 */

export type Mode = "portrait" | "work" | "lab" | "toolbox" | "contact";
export type Stage = "hero" | "panel";
export type Params = { radius: number; force: number; swirl: number; spring: number; trail: number };
export const defaultParams: Params = { radius: 120, force: 3.2, swirl: 0.9, spring: 1, trail: 0.34 };

export type FieldStats = { fps: number; n: number; mode: Mode; stage: Stage; anchors: number };
export type FieldHandle = {
  setMode: (m: Mode) => void;
  setStage: (s: Stage) => void;
  /** Light up one anchor (a role, a card, a skill group) or none. */
  highlight: (anchor: number | null) => void;
  ripple: (x: number, y: number, power?: number) => void;
  scatter: () => void;
  /** Kick every particle, e.g. with scroll velocity. */
  nudge: (dx: number, dy: number) => void;
  /** Device tilt, -1..1 on each axis. */
  tilt: (x: number, y: number) => void;
  setParams: (p: Partial<Params>) => void;
  setWireframe: (on: boolean) => void;
  stats: () => FieldStats;
  focal: () => { x: number; y: number };
  /** False while something opaque covers the canvas: the loop sleeps until it is visible again. */
  setVisible: (on: boolean) => void;
};

type Box = { x: number; y: number; w: number; h: number };
type Anchor = { x: number; y: number; rot: number; scale: number; c: number; s: number };
type Label = { a: number; dx: number; dy: number; text: string; size: number; alpha: number; align: CanvasTextAlign };

const MOBILE = 820;
const PORTRAIT_SRC = "/assets/portrait.svg";
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Slots are the shapes' points before they're dealt out to particles. tint: 0 base, 1 accent, 2 hot, 3 dim. */
class Slots {
  a: number[] = [];
  b: number[] = [];
  f: number[] = [];
  u: number[] = [];
  v: number[] = [];
  c: number[] = [];
  pt(a: number, u: number, v: number, c = 0) {
    this.a.push(a);
    this.b.push(a);
    this.f.push(0);
    this.u.push(u);
    this.v.push(v);
    this.c.push(c);
  }
  edge(a: number, b: number, f: number, c = 3) {
    this.a.push(a);
    this.b.push(b);
    this.f.push(f);
    this.u.push(0);
    this.v.push(0);
    this.c.push(c);
  }
  line(a: number, x0: number, y0: number, x1: number, y1: number, step: number, c = 0) {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i <= n; i++) this.pt(a, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c);
  }
  disc(a: number, r: number, n: number, c = 0) {
    // sunflower spiral: even fill
    for (let i = 0; i < n; i++) {
      const rr = r * Math.sqrt((i + 0.5) / n),
        th = i * 2.39996;
      this.pt(a, Math.cos(th) * rr, Math.sin(th) * rr, c);
    }
  }
  get length() {
    return this.a.length;
  }
}

/** Small deterministic random so layouts don't jump between rebuilds. */
const rng = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const parseMonth = (s: string | undefined, now: number) => {
  if (!s) return now;
  const [m, y] = s.split(" ");
  return +y + Math.max(0, MONTHS.indexOf(m)) / 12;
};

export const Field = forwardRef<FieldHandle, { theme: string }>(function Field({ theme }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bloomRef = useRef<HTMLCanvasElement>(null);
  const api = useRef<FieldHandle | null>(null);
  const themeRef = useRef<() => void>(() => {});

  useImperativeHandle(ref, () => ({
    setMode: m => api.current?.setMode(m),
    setStage: s => api.current?.setStage(s),
    highlight: a => api.current?.highlight(a),
    ripple: (x, y, p) => api.current?.ripple(x, y, p),
    scatter: () => api.current?.scatter(),
    nudge: (x, y) => api.current?.nudge(x, y),
    tilt: (x, y) => api.current?.tilt(x, y),
    setParams: p => api.current?.setParams(p),
    setWireframe: on => api.current?.setWireframe(on),
    stats: () => api.current?.stats() ?? { fps: 0, n: 0, mode: "portrait", stage: "hero", anchors: 0 },
    focal: () => api.current?.focal() ?? { x: 0, y: 0 },
    setVisible: on => api.current?.setVisible(on),
  }));

  useEffect(() => {
    themeRef.current();
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current,
      bloom = bloomRef.current;
    if (!canvas || !bloom) return;
    const ctx = canvas.getContext("2d");
    const bctx = bloom.getContext("2d");
    if (!ctx || !bctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fontFamily = akkurat.style.fontFamily;

    let W = 0,
      H = 0,
      N = 0,
      raf = 0,
      alive = true;
    let px = new Float32Array(0),
      py = new Float32Array(0),
      vx = new Float32Array(0),
      vy = new Float32Array(0),
      tx = new Float32Array(0),
      ty = new Float32Array(0),
      seed = new Float32Array(0),
      lu = new Float32Array(0),
      lv = new Float32Array(0),
      fr = new Float32Array(0),
      aA = new Int16Array(0),
      aB = new Int16Array(0),
      tint = new Uint8Array(0);
    let portraitPts: number[] = [];

    let mode: Mode = "portrait";
    let stage: Stage = "hero";
    let anchors: Anchor[] = [];
    let labels: Label[] = [];
    let groupsOf: number[][] = []; // anchor -> anchors lit with it
    let hi = new Uint8Array(0);
    let hiAnchor: number | null = null;
    let animate: ((t: number) => void) | null = null;
    let physics = { k: 0.045, damp: 0.84, noise: 0.08, force: 1 };
    let scatterT = 0;
    let wire = false;
    const params: Params = { ...defaultParams };

    const mouse = { x: -9999, y: -9999, lx: 0, ly: 0, ax: 0, ay: 0, vx: 0, vy: 0 };
    const tiltIn = { x: 0, y: 0 },
      tiltS = { x: 0, y: 0 };
    let fps = 60,
      lastT = performance.now();

    const colors = {
      base: "235,229,216",
      alt: "240,163,94",
      hot: "255,250,240",
      ink: "235,229,216",
      bg: "#151514",
      blend: "lighter",
    };
    const readColors = () => {
      const cs = getComputedStyle(document.documentElement);
      const g = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
      colors.base = g("--p-base", colors.base);
      colors.alt = g("--p-alt", colors.alt);
      colors.hot = g("--p-hot", colors.hot);
      colors.ink = g("--p-ink", colors.base);
      colors.blend = g("--p-blend", colors.blend);
      colors.bg = g("--bg", colors.bg);
    };
    themeRef.current = () =>
      requestAnimationFrame(() => {
        readColors();
        if (reduce) drawStatic();
        else wake();
      });

    /* ---------------- geometry ---------------- */
    const mobile = () => W < MOBILE;
    const fit = (text: string, max: number, size: number) => {
      ctx.font = `700 ${size}px ${fontFamily}, system-ui, sans-serif`;
      if (ctx.measureText(text).width <= max) return text;
      let t = text;
      while (t.length > 1 && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
      return t.trimEnd() + "…";
    };
    const stageBox = (): Box => {
      if (stage === "panel") {
        const m = mobile() ? 16 : Math.max(48, W * 0.06);
        return mobile() ? { x: m, y: 82, w: W - 2 * m, h: H * 0.24 } : { x: m, y: 84, w: W - 2 * m, h: H * 0.28 };
      }
      return mobile() ? { x: 16, y: 72, w: W - 32, h: H * 0.4 } : { x: W * 0.5, y: H * 0.15, w: W * 0.44, h: H * 0.64 };
    };
    const portraitBox = (): Box => {
      if (mobile()) {
        const h = Math.min(H * 0.46, W * 0.95);
        return { x: (W - h * 1.1) / 2, y: 64, w: h * 1.1, h };
      }
      const h = H * 0.92,
        w = h * 1.1;
      return { x: W - w * 0.92, y: (H - h) / 2 + H * 0.02, w, h };
    };

    const img = new Image();
    img.src = PORTRAIT_SRC;
    const samplePortrait = () => {
      const box = portraitBox(),
        step = mobile() ? 2 : 3;
      const off = document.createElement("canvas");
      off.width = Math.max(1, Math.ceil(box.w));
      off.height = Math.max(1, Math.ceil(box.h));
      const o = off.getContext("2d", { willReadFrequently: true })!;
      o.drawImage(img, 0, 0, off.width, off.height);
      const data = o.getImageData(0, 0, off.width, off.height).data;
      const pts: number[] = [];
      for (let y = 0; y < off.height; y += step)
        for (let x = 0; x < off.width; x += step)
          if (data[(y * off.width + x) * 4 + 3] > 120)
            pts.push(box.x + x + (Math.random() - 0.5) * step * 0.6, box.y + y + (Math.random() - 0.5) * step * 0.6);
      return pts;
    };

    const mkAnchor = (x = 0, y = 0): Anchor => ({ x, y, rot: 0, scale: 1, c: 1, s: 0 });
    const shuffled = (n: number) => {
      const o = new Int32Array(n);
      for (let i = 0; i < n; i++) o[i] = i;
      for (let i = n - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        const t = o[i];
        o[i] = o[j];
        o[j] = t;
      }
      return o;
    };

    /** Deal the slots out to particles. Extra particles double up on random slots (brighter lines). */
    const deal = (sl: Slots, spare?: Slots) => {
      const M = sl.length;
      const order = shuffled(N);
      const pick = M > N ? shuffled(M) : null;
      for (let k = 0; k < N; k++) {
        const i = order[k];
        let src = sl,
          j: number,
          jit = 0;
        if (pick) j = pick[k];
        else if (k < M) j = k;
        else if (spare && spare.length) {
          src = spare;
          j = (k - M) % spare.length;
        } else {
          j = (Math.random() * M) | 0;
          jit = 1.4;
        }
        aA[i] = src.a[j];
        aB[i] = src.b[j];
        fr[i] = src.f[j];
        lu[i] = src.u[j] + (Math.random() - 0.5) * jit;
        lv[i] = src.v[j] + (Math.random() - 0.5) * jit;
        tint[i] = src.c[j];
      }
      hi = new Uint8Array(anchors.length);
      applyHighlight();
    };

    /** Spare particles: faint dust around the stage, on its own slowly drifting anchor. */
    const dustSlots = (a: number, n: number, r: () => number) => {
      const b = stageBox(),
        mx = b.w * 0.18,
        my = b.h * 0.18;
      const d = new Slots();
      for (let k = 0; k < n; k++) d.pt(a, b.x - mx + r() * (b.w + 2 * mx), b.y - my + r() * (b.h + 2 * my), 3);
      return d;
    };

    /* ---------------- the five states ---------------- */
    const layouts: Record<Mode, () => void> = {
      portrait() {
        anchors = [mkAnchor()];
        labels = [];
        groupsOf = [];
        animate = null;
        physics = { k: 0.045, damp: 0.84, noise: 0.08, force: 1 };
        const sl = new Slots();
        for (let i = 0; i < portraitPts.length; i += 2)
          sl.pt(0, portraitPts[i], portraitPts[i + 1], Math.random() < 0.18 ? 1 : 0);
        deal(sl);
      },

      work() {
        const b = stageBox();
        const now = new Date().getFullYear() + new Date().getMonth() / 12;
        const roles = experience.map((e, i) => ({
          e,
          i,
          s: parseMonth(e.start, now),
          t: parseMonth(e.end, now) + 1 / 12,
        }));
        const t0 = Math.floor(Math.min(...roles.map(r => r.s))),
          t1 = now + 0.35;
        const X = (t: number) => b.x + ((t - t0) / (t1 - t0)) * b.w;
        const axisY = b.y + b.h * 0.86;
        const gap = 20; // room for the label of the row below
        const step = mobile() ? 3 : 4;
        anchors = experience.map(() => mkAnchor());
        const base = anchors.length;
        anchors.push(mkAnchor()); // axis, lattice, year labels
        labels = [];
        groupsOf = [];
        animate = null;
        physics = { k: 0.12, damp: 0.68, noise: 0, force: 0.8 };
        const sl = new Slots();
        // rows, oldest first, so overlapping roles stack upward
        const rowsEnd: number[] = [];
        // measure at the bold weight a hovered label uses, so lit labels don't collide either
        ctx.font = `700 12px ${fontFamily}, system-ui, sans-serif`;
        // pass 1: place each role in the lowest row where it and its label fit
        const placed = [...roles]
          .sort((p, q) => p.s - q.s)
          .map(r => {
            const x0 = X(r.s),
              w = Math.max(8, X(r.t) - x0 - 3);
            const lw = ctx.measureText(r.e.company).width + 10;
            // a label that would run off the stage hangs from the block's right edge instead
            const right = x0 + 5 + lw > b.x + b.w;
            const l0 = right ? x0 + w - lw : x0;
            const from = Math.min(x0, l0);
            let row = rowsEnd.findIndex(end => end + 12 < from);
            if (row < 0) row = rowsEnd.length;
            rowsEnd[row] = Math.max(x0 + w, l0 + lw);
            return { r, x0, w, right, row };
          });
        // pass 2: size the blocks so every row, and the top row's label, fits inside the stage
        const rows = Math.max(1, rowsEnd.length);
        const room = axisY - 10 - (b.y + 18);
        const bh = Math.max(10, Math.min(46, (room - (rows - 1) * gap) / rows));
        placed.forEach(({ r, x0, w, right, row }) => {
          {
            const y0 = axisY - 10 - row * (bh + gap);
            const A = anchors[r.i];
            A.x = x0;
            A.y = y0;
            const c = r.i === 0 ? 1 : 0;
            // crisp outline, sparse interior lattice
            sl.line(r.i, 0, 0, w, 0, 1.6, c);
            sl.line(r.i, 0, -bh, w, -bh, 1.6, c);
            sl.line(r.i, 0, 0, 0, -bh, 1.6, c);
            sl.line(r.i, w, 0, w, -bh, 1.6, c);
            for (let x = step * 1.5; x < w - 2; x += step * 1.5)
              for (let y = step * 1.5; y < bh - 2; y += step * 1.5) sl.pt(r.i, x, -y, r.i === 0 ? 1 : 3);
            labels.push(
              right
                ? { a: r.i, dx: w - 5, dy: -bh - 6, text: r.e.company, size: 12, alpha: 0.75, align: "right" }
                : { a: r.i, dx: 5, dy: -bh - 6, text: r.e.company, size: 12, alpha: 0.75, align: "left" },
            );
          }
        });
        // axis + year ticks
        sl.line(base, b.x, axisY, b.x + b.w, axisY, 1.6, 0);
        for (let y = t0; y <= Math.floor(now); y++) {
          const x = X(y);
          sl.line(base, x, axisY, x, axisY + 7, 1.5, 0);
          labels.push({ a: base, dx: x, dy: axisY + 22, text: String(y), size: 11, alpha: 0.6, align: "center" });
        }
        // "now" marker
        const xn = X(now);
        for (let y = axisY; y > b.y; y -= 5) sl.pt(base, xn, y, 1);
        // on the year row, so it never meets the newest role's label at the top
        labels.push({ a: base, dx: xn, dy: axisY + 22, text: "now", size: 11, alpha: 0.8, align: "center" });
        // drafting lattice for the spares
        const g = Math.max(18, b.w / 28);
        for (let x = b.x; x <= b.x + b.w + 0.5; x += g) for (let y = b.y; y <= axisY; y += g) sl.pt(base, x, y, 3);
        deal(sl);
      },

      lab() {
        const b = stageBox();
        const r = rng(7);
        const n = labProjects.length,
          cols = n > 6 ? Math.ceil(n / 2) : 3,
          rows = Math.ceil(n / cols);
        const cellW = b.w / cols,
          cellH = b.h / rows;
        const cw = Math.min(cellW * 0.74, cellH * 0.82 * 1.6),
          ch = cw / 1.6;
        anchors = [];
        const home: { x: number; y: number; rot: number; d: number }[] = [];
        for (let j = 0; j < n; j++) {
          const cx = b.x + cellW * ((j % cols) + 0.5) + (r() - 0.5) * cellW * 0.16;
          const cy = b.y + cellH * (Math.floor(j / cols) + 0.5) + (r() - 0.5) * cellH * 0.14;
          home.push({ x: cx, y: cy, rot: (r() - 0.5) * 0.16, d: 0.5 + r() * 0.5 });
          anchors.push(mkAnchor(cx, cy));
        }
        const dust = anchors.length;
        anchors.push(mkAnchor());
        labels = labProjects.map((p, j) => ({
          a: j,
          dx: -cw / 2,
          dy: ch / 2 + 15,
          // short names on the cards: no "(Acquired)", no emoji, cut to the cell width
          text: fit(p.title.replace(/\s*\(.*?\)/g, "").replace(/[^\x20-\x7E]/g, "").trim(), cellW - 28, 11),
          size: 11,
          alpha: 0.7,
          align: "left" as CanvasTextAlign,
        }));
        groupsOf = [];
        physics = { k: 0.07, damp: 0.78, noise: 0.02, force: 1 };
        const hw = cw / 2,
          hh = ch / 2,
          bar = -hh + ch * 0.15;
        // build at a density that fits the particle budget (m scales every spacing)
        const cards = (m: number) => {
          const sl = new Slots();
          for (let j = 0; j < n; j++) {
            sl.line(j, -hw, -hh, hw, -hh, 1.5 * m);
            sl.line(j, -hw, hh, hw, hh, 1.5 * m);
            sl.line(j, -hw, -hh, -hw, hh, 1.5 * m);
            sl.line(j, hw, -hh, hw, hh, 1.5 * m);
            sl.line(j, -hw, bar, hw, bar, 2 * m);
            // window dots in the title bar
            for (let d = 0; d < 3; d++) {
              const from = sl.length;
              sl.disc(j, 1.6, 8, 1);
              for (let q = from; q < sl.length; q++) {
                sl.u[q] += -hw + 7 + d * 6;
                sl.v[q] += (-hh + bar) / 2;
              }
            }
            // image block: hatched
            const ix0 = -hw + 6,
              ix1 = -hw + cw * 0.55,
              iy0 = bar + 6,
              iy1 = hh - 6;
            sl.line(j, ix0, iy0, ix1, iy0, 2.2 * m, 3);
            sl.line(j, ix0, iy1, ix1, iy1, 2.2 * m, 3);
            sl.line(j, ix0, iy0, ix0, iy1, 2.2 * m, 3);
            sl.line(j, ix1, iy0, ix1, iy1, 2.2 * m, 3);
            for (let k = -(iy1 - iy0); k < ix1 - ix0; k += 9 * m) {
              const xa = Math.max(0, k),
                ya = Math.max(0, -k);
              const len = Math.min(ix1 - ix0 - xa, iy1 - iy0 - ya);
              if (len > 2) sl.line(j, ix0 + xa, iy0 + ya, ix0 + xa + len, iy0 + ya + len, 3.4 * m, 3);
            }
            // text lines
            const tx0 = ix1 + 8;
            [0.9, 0.7, 0.8, 0.5].forEach((f, k) => {
              const y = iy0 + 4 + k * Math.max(7, (iy1 - iy0) / 5);
              if (y < iy1) sl.line(j, tx0, y, tx0 + (hw - 8 - tx0) * f, y, 2.2 * m, k === 0 ? 1 : 0);
            });
          }
          return sl;
        };
        let m = 1,
          sl = cards(m);
        while (sl.length > N * 0.7 && m < 8) sl = cards((m *= 1.2));
        const spare = dustSlots(dust, 2500, r);
        let svx = 0,
          svy = 0;
        animate = t => {
          svx = svx * 0.9 + mouse.vx * 0.1;
          svy = svy * 0.9 + mouse.vy * 0.1;
          for (let j = 0; j < n; j++) {
            const h = home[j],
              A = anchors[j];
            const dx = mouse.x - h.x,
              dy = mouse.y - h.y;
            const near = Math.max(0, 1 - Math.hypot(dx, dy) / (cw * 0.9));
            A.x = h.x + Math.sin(t * 0.7 + j * 1.7) * 4 + tiltS.x * 16 * h.d - svx * 0.6 * h.d;
            A.y = h.y + Math.cos(t * 0.6 + j) * 5 + tiltS.y * 12 * h.d - svy * 0.6 * h.d;
            A.rot = h.rot + Math.max(-0.4, Math.min(0.4, svx * 0.012 * h.d)) + Math.sin(t * 0.4 + j) * 0.015;
            A.scale = 1 + near * 0.08 + (hi[j] ? 0.07 : 0);
          }
          anchors[dust].x = Math.sin(t * 0.1) * 8;
          anchors[dust].y = Math.cos(t * 0.13) * 8;
        };
        deal(sl, spare);
      },

      toolbox() {
        const b = stageBox();
        const r = rng(11);
        const cx = b.x + b.w / 2,
          cy = b.y + b.h / 2;
        const R = Math.min(b.w * 0.42, b.h * 1.1);
        type P3 = { x: number; y: number; z: number };
        const g3: P3[] = skills.map((_, j) => {
          const a = (j / skills.length) * Math.PI * 2 + r() * 0.3;
          return { x: Math.cos(a) * R, z: Math.sin(a) * R, y: (r() - 0.5) * b.h * 0.5 };
        });
        const item3: { g: number; p: P3 }[] = [];
        const sat = Math.min(b.w, b.h) * 0.16;
        skills.forEach((grp, j) =>
          grp.items.forEach((_, k) => {
            const th = (k / grp.items.length) * Math.PI * 2 + r(),
              ph = (r() - 0.5) * 1.6;
            item3.push({
              g: j,
              p: {
                x: g3[j].x + Math.cos(th) * Math.cos(ph) * sat,
                y: g3[j].y + Math.sin(ph) * sat * 0.8,
                z: g3[j].z + Math.sin(th) * Math.cos(ph) * sat,
              },
            });
          }),
        );
        const G = skills.length;
        anchors = [...g3.map(() => mkAnchor()), ...item3.map(() => mkAnchor())];
        const dust = anchors.length;
        anchors.push(mkAnchor());
        groupsOf = skills.map((_, j) => [j, ...item3.map((it, k) => (it.g === j ? G + k : -1)).filter(k => k >= 0)]);
        labels = skills.map((s, j) => ({
          a: j,
          dx: 12,
          dy: -10,
          text: s.name,
          size: 11,
          alpha: 0.75,
          align: "left" as CanvasTextAlign,
        }));
        physics = { k: 0.05, damp: 0.84, noise: 0.03, force: 1 };
        const sl = new Slots();
        g3.forEach((_, j) => sl.disc(j, 7, 80, 1));
        item3.forEach((_, k) => sl.disc(G + k, 2.4, 14, 0));
        const dotted = (a: number, b2: number, len: number, c: number) => {
          const n = Math.max(2, Math.round(len / 5));
          for (let i = 1; i < n; i++) sl.edge(a, b2, i / n, c);
        };
        item3.forEach((it, k) => dotted(it.g, G + k, sat, 3));
        for (let j = 0; j < G; j++) dotted(j, (j + 1) % G, R * 0.9, 0);
        [
          [0, 3],
          [1, 3],
          [2, 4],
          [3, 5],
          [1, 2],
        ].forEach(([p, q]) => q < G && dotted(p, q, R * 1.4, 3));
        const spare = dustSlots(dust, 2500, r);
        const project = (p: P3, ang: number, A: Anchor) => {
          const c = Math.cos(ang),
            s = Math.sin(ang);
          const x = p.x * c - p.z * s,
            z = p.x * s + p.z * c;
          const k = 1 / (1 + z / (R * 3.2));
          A.x = cx + x * k;
          A.y = cy + p.y * k * 0.9;
          A.scale = k;
        };
        animate = t => {
          const ang = t * 0.09 + tiltS.x * 0.5 + (mouse.x > 0 ? ((mouse.x - cx) / W) * 0.25 : 0);
          g3.forEach((p, j) => project(p, ang, anchors[j]));
          item3.forEach((it, k) => project(it.p, ang, anchors[G + k]));
          anchors[dust].x = Math.sin(t * 0.07) * 10;
        };
        deal(sl, spare);
      },

      contact() {
        const b = stageBox();
        const cx = b.x + b.w / 2,
          cy = b.y + b.h / 2;
        const maxR = Math.min(b.w, b.h) * (stage === "panel" ? 0.5 : 0.46);
        const rings = 10;
        anchors = [];
        const sl = new Slots();
        anchors.push(mkAnchor(cx, cy));
        sl.disc(0, 5, 90, 2);
        for (let i = 1; i <= rings; i++) {
          anchors.push(mkAnchor(cx, cy));
          const rr = 8 + Math.pow(i / rings, 1.6) * maxR;
          const n = Math.round((Math.PI * 2 * rr) / (2.4 + i * 0.35));
          for (let k = 0; k < n; k++) {
            const th = (k / n) * Math.PI * 2;
            sl.pt(i, Math.cos(th) * rr, Math.sin(th) * rr * 0.92, i <= 4 ? 1 : i <= 7 ? 0 : 3);
          }
        }
        labels = [];
        groupsOf = [];
        physics = { k: 0.022, damp: 0.9, noise: 0.01, force: 0.35 };
        animate = t => {
          for (let i = 0; i <= rings; i++) {
            const A = anchors[i];
            A.x = cx + tiltS.x * 10;
            A.y = cy + tiltS.y * 10;
            A.rot = (i % 2 ? 1 : -1) * t * (0.12 / (1 + i * 0.4));
            A.scale = 1 + 0.045 * Math.sin(t * 1.5 - i * 0.32);
          }
        };
        deal(sl);
      },
    };

    const applyHighlight = () => {
      hi.fill(0);
      if (hiAnchor == null || hiAnchor >= hi.length) return;
      for (const a of groupsOf[hiAnchor] ?? [hiAnchor]) if (a < hi.length) hi[a] = 1;
    };

    /* ---------------- build / targets / draw ---------------- */
    const alloc = (n: number) => {
      N = n;
      px = new Float32Array(N);
      py = new Float32Array(N);
      vx = new Float32Array(N);
      vy = new Float32Array(N);
      tx = new Float32Array(N);
      ty = new Float32Array(N);
      lu = new Float32Array(N);
      lv = new Float32Array(N);
      fr = new Float32Array(N);
      aA = new Int16Array(N);
      aB = new Int16Array(N);
      tint = new Uint8Array(N);
      seed = new Float32Array(N);
      for (let i = 0; i < N; i++) seed[i] = Math.random();
    };

    const build = (first: boolean) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bloom.width = Math.ceil(W / 4);
      bloom.height = Math.ceil(H / 4);
      portraitPts = samplePortrait();
      const n = portraitPts.length / 2;
      const oldX = px,
        oldY = py;
      alloc(n);
      for (let i = 0; i < N; i++) {
        if (!first && oldX.length) {
          px[i] = oldX[i % oldX.length];
          py[i] = oldY[i % oldY.length];
        } else if (reduce) {
          px[i] = portraitPts[i * 2];
          py[i] = portraitPts[i * 2 + 1];
        } else {
          const a = Math.random() * Math.PI * 2,
            r = Math.max(W, H) * (0.6 + Math.random() * 0.6);
          px[i] = W / 2 + Math.cos(a) * r;
          py[i] = H / 2 + Math.sin(a) * r;
        }
      }
      layouts[mode]();
    };

    let t = 0;
    const computeTargets = (s = 1) => {
      if (animate) animate(t);
      for (const A of anchors) {
        A.c = Math.cos(A.rot) * A.scale;
        A.s = Math.sin(A.rot) * A.scale;
      }
      const ease = 1 - Math.pow(0.94, s);
      tiltS.x += (tiltIn.x - tiltS.x) * ease;
      tiltS.y += (tiltIn.y - tiltS.y) * ease;
      const ox = mode === "portrait" ? tiltS.x * 10 : 0,
        oy = mode === "portrait" ? tiltS.y * 10 : 0;
      for (let i = 0; i < N; i++) {
        const A = anchors[aA[i]];
        let bx = A.x,
          by = A.y;
        if (aB[i] !== aA[i]) {
          const B = anchors[aB[i]];
          bx += (B.x - A.x) * fr[i];
          by += (B.y - A.y) * fr[i];
        }
        tx[i] = bx + A.c * lu[i] - A.s * lv[i] + ox;
        ty[i] = by + A.s * lu[i] + A.c * lv[i] + oy;
      }
    };

    function drawStatic() {
      computeTargets();
      px.set(tx);
      py.set(ty);
      ctx!.globalCompositeOperation = "source-over";
      ctx!.globalAlpha = 1;
      ctx!.fillStyle = colors.bg;
      ctx!.fillRect(0, 0, W, H);
      ctx!.fillStyle = `rgba(${colors.base},0.85)`;
      for (let i = 0; i < N; i++) ctx!.fillRect(px[i], py[i], 1.4, 1.4);
      drawLabels();
    }

    const drawLabels = () => {
      if (!labels.length) return;
      ctx.globalCompositeOperation = "source-over";
      ctx.textBaseline = "alphabetic";
      for (const L of labels) {
        const A = anchors[L.a];
        const x = A.x + A.c * L.dx - A.s * L.dy,
          y = A.y + A.s * L.dx + A.c * L.dy;
        const lit = hiAnchor != null && hi[L.a];
        const dim = hiAnchor != null && !lit;
        ctx.font = `${lit ? 700 : 500} ${L.size}px ${fontFamily}, system-ui, sans-serif`;
        ctx.textAlign = L.align;
        ctx.fillStyle = `rgba(${lit ? colors.alt : colors.ink},${dim ? L.alpha * 0.35 : lit ? 1 : L.alpha})`;
        ctx.fillText(L.text, x, y);
      }
    };

    const drawWire = () => {
      const b = stageBox();
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = `rgba(${colors.alt},0.6)`;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h);
      ctx.setLineDash([]);
      ctx.font = `10px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = `rgba(${colors.alt},0.9)`;
      ctx.textAlign = "left";
      ctx.fillText(
        `stage:${stage} ${Math.round(b.w)}×${Math.round(b.h)} @ ${Math.round(b.x)},${Math.round(b.y)}`,
        b.x + 4,
        b.y - 6,
      );
      ctx.strokeStyle = `rgba(${colors.ink},0.22)`;
      ctx.beginPath();
      for (let i = 0; i < N; i += 37) {
        ctx.moveTo(px[i], py[i]);
        ctx.lineTo(tx[i], ty[i]);
      }
      ctx.stroke();
      ctx.strokeStyle = `rgba(${colors.alt},0.8)`;
      anchors.forEach((A, k) => {
        ctx.beginPath();
        ctx.moveTo(A.x - 5, A.y);
        ctx.lineTo(A.x + 5, A.y);
        ctx.moveTo(A.x, A.y - 5);
        ctx.lineTo(A.x, A.y + 5);
        ctx.stroke();
        if (anchors.length < 30) ctx.fillText(`a${k}`, A.x + 6, A.y - 4);
      });
      if (mouse.x > -999) {
        ctx.strokeStyle = `rgba(${colors.alt},0.5)`;
        ctx.beginPath();
        ctx.arc(mouse.x, mouse.y, params.radius * (mobile() ? 0.6 : 1), 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    /* ---------------- loop ----------------
     * Physics is scaled by elapsed time (s = 1 at 60 fps), so a 120 Hz screen runs at the same speed.
     * The loop sleeps when the canvas is covered or the shape has settled, and wake() restarts it. */
    let sleeping = false,
      visible = true,
      calm = 0;
    let col = new Uint8Array(0);
    const wake = () => {
      if (!alive || reduce || !sleeping || !N) return;
      sleeping = false;
      calm = 0;
      lastT = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const frame = (now: number) => {
      if (!alive) return;
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      if (dt > 0) fps = fps * 0.92 + (1 / dt) * 0.08;
      const sc = Math.min(2.5, Math.max(0.25, dt * 60));
      t += sc / 60;
      mouse.vx = mouse.ax;
      mouse.vy = mouse.ay;
      mouse.ax = mouse.ay = 0;
      computeTargets(sc);

      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1 - Math.pow(1 - params.trail, sc);
      ctx.fillStyle = colors.bg;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;

      const R = params.radius * (mobile() ? 0.6 : 1),
        R2 = R * R;
      const scattering = scatterT > 0;
      const k = (scattering ? 0 : physics.k * params.spring) * sc;
      const damp = Math.pow(scattering ? 0.985 : physics.damp, sc);
      const F = params.force * physics.force * sc,
        sw = params.swirl;
      const noise = physics.noise * sc;
      const mx = mouse.x,
        my = mouse.y;
      const anyHi = hiAnchor != null;
      if (col.length < N) col = new Uint8Array(N);
      let moving = 0;
      for (let i = 0; i < N; i++) {
        let ax = (tx[i] - px[i]) * k,
          ay = (ty[i] - py[i]) * k;
        const sd = seed[i];
        if (noise) {
          ax += Math.sin(py[i] * 0.012 + t * 1.3 + sd * 6) * noise;
          ay += Math.cos(px[i] * 0.012 + t * 1.1 + sd * 6) * noise;
        }
        const dx = px[i] - mx,
          dy = py[i] - my,
          d2 = dx * dx + dy * dy;
        if (d2 < R2) {
          const d = Math.sqrt(d2) + 0.001,
            f = (1 - d / R) * F;
          ax += (dx / d) * f - (dy / d) * f * sw;
          ay += (dy / d) * f + (dx / d) * f * sw;
        }
        vx[i] = (vx[i] + ax) * damp;
        vy[i] = (vy[i] + ay) * damp;
        px[i] += vx[i] * sc;
        py[i] += vy[i] * sc;
        const spd = Math.abs(vx[i]) + Math.abs(vy[i]);
        if (spd > moving) moving = spd;
        // colour bucket: 0 base, 1 alt, 2 hot (fast), 3 dimmed, 4 lit
        col[i] =
          anyHi && (hi[aA[i]] || hi[aB[i]]) ? 4 : spd > 6 ? 2 : anyHi && tint[i] !== 3 ? 3 : tint[i];
      }

      // one fillStyle per colour, not per particle
      ctx.globalCompositeOperation = colors.blend as GlobalCompositeOperation;
      const fills = [
        `rgba(${colors.base},0.78)`,
        `rgba(${colors.alt},0.9)`,
        `rgba(${colors.hot},0.95)`,
        `rgba(${colors.base},0.3)`,
        `rgba(${colors.alt},1)`,
      ];
      const small = mobile() ? 1.4 : 1.1;
      for (let b = 0; b < 5; b++) {
        ctx.fillStyle = fills[b];
        const extra = b === 4 ? 0.5 : 0;
        for (let i = 0; i < N; i++) {
          if (col[i] !== b) continue;
          const sp = Math.min(1, (Math.abs(vx[i]) + Math.abs(vy[i])) * 0.25);
          const size = small + sp * 1.2 + extra;
          ctx.fillRect(px[i], py[i], size, size);
        }
      }
      drawLabels();
      if (wire) drawWire();
      ctx.globalCompositeOperation = "source-over";
      if (colors.blend === "lighter") {
        bctx.globalCompositeOperation = "copy";
        bctx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
      }
      if (scattering && (scatterT -= sc / 60) <= 0) scatterT = 0;

      // settled = nothing drifts, nothing animates, nothing moves
      const still = !physics.noise && !animate && !scattering && moving < 0.02;
      calm = still ? calm + 1 : 0;
      if (!visible || calm > 45) {
        sleeping = true;
        return;
      }
      raf = requestAnimationFrame(frame);
    };

    const relayout = () => {
      layouts[mode]();
      if (reduce) drawStatic();
    };

    api.current = {
      setMode: m => {
        if (!N || m === mode) return;
        mode = m;
        hiAnchor = null;
        relayout();
        wake();
      },
      setStage: s => {
        if (!N || s === stage) return;
        stage = s;
        relayout();
        wake();
      },
      highlight: a => {
        hiAnchor = a;
        applyHighlight();
        if (reduce) drawStatic();
        else wake();
      },
      ripple: (x, y, power = 1) => {
        if (reduce) return;
        const R = 260 * power;
        for (let i = 0; i < N; i++) {
          const dx = px[i] - x,
            dy = py[i] - y,
            d = Math.hypot(dx, dy) + 0.001;
          if (d < R) {
            const f = (1 - d / R) * 9 * power;
            vx[i] += (dx / d) * f;
            vy[i] += (dy / d) * f;
          }
        }
        wake();
      },
      scatter: () => {
        if (reduce) return;
        scatterT = 1.2;
        for (let i = 0; i < N; i++) {
          const dx = px[i] - W / 2,
            dy = py[i] - H / 2,
            d = Math.hypot(dx, dy) + 1;
          vx[i] += (dx / d) * (6 + seed[i] * 18);
          vy[i] += (dy / d) * (6 + seed[i] * 18);
        }
        wake();
      },
      nudge: (dx, dy) => {
        if (reduce) return;
        for (let i = 0; i < N; i++) {
          vx[i] += dx * (0.4 + seed[i]);
          vy[i] += dy * (0.4 + seed[i]);
        }
        wake();
      },
      tilt: (x, y) => {
        tiltIn.x = Math.max(-1, Math.min(1, x));
        tiltIn.y = Math.max(-1, Math.min(1, y));
        wake();
      },
      setParams: p => {
        Object.assign(params, p);
        wake();
      },
      setWireframe: on => {
        wire = on;
        wake();
      },
      stats: () => ({ fps: Math.round(fps), n: N, mode, stage, anchors: anchors.length }),
      focal: () => {
        const b = stageBox();
        return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      },
      setVisible: on => {
        visible = on;
        if (on) wake();
      },
    };

    const onMove = (e: PointerEvent) => {
      if (mouse.x > -999) {
        mouse.ax += e.clientX - mouse.x;
        mouse.ay += e.clientY - mouse.y;
      }
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      wake();
    };
    const onLeave = () => {
      mouse.x = mouse.y = -9999;
    };
    let rt: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        build(false);
        if (reduce) drawStatic();
        else wake();
      }, 150);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("touchend", onLeave);
    window.addEventListener("resize", onResize);

    const start = () => {
      if (!alive) return;
      readColors();
      build(true);
      if (reduce) drawStatic();
      else {
        ctx.fillStyle = colors.bg;
        ctx.fillRect(0, 0, W, H);
        raf = requestAnimationFrame(frame);
      }
    };
    const ready = document.fonts ? document.fonts.ready : Promise.resolve();
    if (img.complete && img.naturalWidth) ready.then(start);
    else img.onload = () => ready.then(start);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(rt);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("touchend", onLeave);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} aria-hidden="true" className="fixed inset-0 w-screen h-screen block" />
      <canvas ref={bloomRef} aria-hidden="true" className="px-bloom" />
    </>
  );
});
