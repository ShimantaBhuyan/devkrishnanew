import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { defaultParams, type FieldHandle, type FieldStats, type Params } from "./Field";

/* ------------------------------------------------------------------
 * ⌘K command palette
 * ------------------------------------------------------------------ */
export type Command = { id: string; label: string; hint?: string; group: string; run: () => void; on?: boolean };

export function CommandPalette({ open, onClose, commands }: { open: boolean; onClose: () => void; commands: Command[] }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? commands.filter(c => (c.label + " " + c.group).toLowerCase().includes(s)) : commands;
  }, [q, commands]);

  useEffect(() => {
    if (open) {
      setQ("");
      setAt(0);
      requestAnimationFrame(() => input.current?.focus());
    }
  }, [open]);
  useEffect(() => setAt(0), [q]);

  if (!open) return null;
  const run = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    c.run();
  };
  let lastGroup = "";
  return (
    <div className="px-palette-scrim" onMouseDown={onClose}>
      <div className="px-palette" role="dialog" aria-label="Command palette" onMouseDown={e => e.stopPropagation()}>
        <input
          ref={input}
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Type a command… (wireframe, fps, work, sound)"
          aria-label="Search commands"
          onKeyDown={e => {
            if (e.key === "ArrowDown") (e.preventDefault(), setAt(a => Math.min(list.length - 1, a + 1)));
            else if (e.key === "ArrowUp") (e.preventDefault(), setAt(a => Math.max(0, a - 1)));
            else if (e.key === "Enter") run(list[at]);
            else if (e.key === "Escape") onClose();
          }}
        />
        <ul role="listbox">
          {list.map((c, i) => {
            const head = c.group !== lastGroup ? (lastGroup = c.group) : null;
            return (
              <li key={c.id}>
                {head && <p className="px-palette-group">{head}</p>}
                <button role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onClick={() => run(c)}>
                  <span>{c.label}</span>
                  {c.on !== undefined && <i className={`px-pill ${c.on ? "is-on" : ""}`}>{c.on ? "on" : "off"}</i>}
                  {c.hint && <kbd>{c.hint}</kbd>}
                </button>
              </li>
            );
          })}
          {!list.length && <li className="px-dim px-palette-empty">Nothing matches “{q}”.</li>}
        </ul>
        <p className="px-palette-foot">
          <kbd>↑</kbd>
          <kbd>↓</kbd> move · <kbd>↵</kbd> run · <kbd>esc</kbd> close
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
 * Sound toggle with a tiny waveform
 * ------------------------------------------------------------------ */
export function SoundToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      className={`px-icon-btn px-wave ${on ? "is-on" : ""}`}
      onClick={onToggle}
      aria-pressed={on}
      aria-label={on ? "Mute interface sounds" : "Turn on interface sounds"}
      title={on ? "Sound on" : "Sound off"}
    >
      {[0, 1, 2, 3, 4].map(i => (
        <i key={i} style={{ ["--i" as string]: i }} />
      ))}
    </button>
  );
}

/* ------------------------------------------------------------------
 * Material switch
 * ------------------------------------------------------------------ */
export function MaterialToggle({ theme, onToggle }: { theme: string; onToggle: (x: number, y: number) => void }) {
  const next = theme === "dark" ? "Drafting paper" : "Studio dark";
  return (
    <button
      className="px-material"
      onClick={e => {
        const r = e.currentTarget.getBoundingClientRect();
        onToggle(r.left + r.width / 2, r.top + r.height / 2);
      }}
      aria-label={`Switch material to ${next}`}
      title={`Switch to ${next}`}
    >
      <span className="px-swatch" aria-hidden="true" />
      <span className="px-material-label">{theme === "dark" ? "Studio" : "Paper"}</span>
    </button>
  );
}

/* ------------------------------------------------------------------
 * A reticle that pulses until the first pointer move, in place of "move your cursor"
 * ------------------------------------------------------------------ */
export function CursorReticle({ hidden }: { hidden: boolean }) {
  const [moved, setMoved] = useState(false);
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    setTouch(window.matchMedia("(hover: none)").matches);
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      setMoved(true);
      window.removeEventListener("pointermove", onMove);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);
  if (touch) return null;
  return (
    <div className={`px-reticle ${moved || hidden ? "is-gone" : ""}`} aria-hidden="true">
      <i />
    </div>
  );
}

/* ------------------------------------------------------------------
 * Inspector overlays: layout grid, FPS / field stats, physics knobs
 * ------------------------------------------------------------------ */
export function GridOverlay() {
  return (
    <div className="px-grid" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <i key={i}>
          <span>{i + 1}</span>
        </i>
      ))}
    </div>
  );
}

export function StatsHUD({ field }: { field: RefObject<FieldHandle> }) {
  const [s, setS] = useState<FieldStats | null>(null);
  const hist = useRef<number[]>([]);
  useEffect(() => {
    const id = setInterval(() => {
      const st = field.current?.stats();
      if (!st) return;
      hist.current = [...hist.current.slice(-39), st.fps];
      setS(st);
    }, 200);
    return () => clearInterval(id);
  }, [field]);
  if (!s) return null;
  const pts = hist.current.map((f, i) => `${i * 3},${24 - Math.min(24, (f / 120) * 24)}`).join(" ");
  return (
    <div className="px-hud" aria-hidden="true">
      <div className="px-hud-row">
        <b>{s.fps}</b> fps
        <svg viewBox="0 0 117 24" width="117" height="24">
          <polyline points={pts} />
        </svg>
      </div>
      <div>{s.n.toLocaleString()} particles · {s.anchors} anchors</div>
      <div>
        mode <b>{s.mode}</b> · stage <b>{s.stage}</b>
      </div>
    </div>
  );
}

const KNOBS: { k: keyof Params; label: string; min: number; max: number; step: number }[] = [
  { k: "radius", label: "Cursor radius", min: 20, max: 300, step: 1 },
  { k: "force", label: "Cursor force", min: 0, max: 10, step: 0.1 },
  { k: "swirl", label: "Swirl", min: -2, max: 2, step: 0.05 },
  { k: "spring", label: "Spring ×", min: 0.1, max: 3, step: 0.05 },
  { k: "trail", label: "Trail fade", min: 0.04, max: 1, step: 0.01 },
];

export function PhysicsPanel({ field, onClose }: { field: RefObject<FieldHandle>; onClose: () => void }) {
  const [p, setP] = useState<Params>({ ...defaultParams });
  const set = (k: keyof Params, v: number) => {
    const n = { ...p, [k]: v };
    setP(n);
    field.current?.setParams(n);
  };
  return (
    <div className="px-physics" role="region" aria-label="Physics parameters">
      <header>
        <b>Physics</b>
        <span>
          <button
            onClick={() => {
              setP({ ...defaultParams });
              field.current?.setParams(defaultParams);
            }}
          >
            reset
          </button>
          <button onClick={onClose} aria-label="Close physics panel">
            ×
          </button>
        </span>
      </header>
      {KNOBS.map(n => (
        <label key={n.k}>
          <span>
            {n.label}
            <output>{p[n.k].toFixed(n.step < 1 ? 2 : 0)}</output>
          </span>
          <input type="range" min={n.min} max={n.max} step={n.step} value={p[n.k]} onChange={e => set(n.k, +e.target.value)} />
        </label>
      ))}
    </div>
  );
}
