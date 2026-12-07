import Head from "next/head";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// @ts-expect-error -- the project has no @types/react-dom
import { flushSync } from "react-dom";
import { useTheme } from "../components/Layout";
import { CommandPalette, CursorReticle, GridOverlay, MaterialToggle, PhysicsPanel, SoundToggle, StatsHUD, type Command } from "../components/proto/Chrome";
import { Field, type FieldHandle, type Mode } from "../components/proto/Field";
import { ContactPanel, LabPanel, ToolboxPanel, WorkPanel, useIST } from "../components/proto/Panels";
import { thesis } from "../components/proto/content";
import { sound } from "../components/proto/sound";
import { currentRole, experience, firstYear } from "../data/experience";
import { profile, socials } from "../data/site";

/**
 * Homepage: a particle field that morphs per section (Work, Lab, Toolbox, Contact), each opening as a panel.
 * The particle engine lives in components/proto/Field.tsx; panels in components/proto/Panels.tsx.
 */

type Section = Exclude<Mode, "portrait">;

const SECTIONS: { mode: Section; label: string; note: string }[] = [
  { mode: "work", label: "Work", note: `${experience.length} roles · ${firstYear} → now` },
  { mode: "lab", label: "Lab", note: "weekend builds you can run" },
  { mode: "toolbox", label: "Toolbox", note: "tools → problems solved" },
  { mode: "contact", label: "Contact", note: "copy email · IST" },
];

const isSection = (h: string): h is Section => SECTIONS.some(s => s.mode === h);

export default function HomePage() {
  const { theme, setTheme } = useTheme();
  const field = useRef<FieldHandle>(null);
  const hero = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Section | null>(null);
  const [palette, setPalette] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [wire, setWire] = useState(false);
  const [fps, setFps] = useState(false);
  const [grid, setGrid] = useState(false);
  const [physics, setPhysics] = useState(false);
  const [isMac, setIsMac] = useState(true);
  const ist = useIST();

  /* ---- page setup ---- */
  useEffect(() => {
    const html = document.documentElement;
    html.dataset.proto = "1";
    setSoundOn(sound.init());
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const fromHash = location.hash.slice(1);
    const t = isSection(fromHash) ? setTimeout(() => show(fromHash), 900) : 0;
    // Back / Forward (and typed hashes) open and close sections
    const onPop = () => {
      const h = location.hash.slice(1);
      if (isSection(h)) show(h);
      else hide();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      clearTimeout(t);
      window.removeEventListener("popstate", onPop);
      delete html.dataset.proto;
      delete html.dataset.wire;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (wire) document.documentElement.dataset.wire = "1";
    else delete document.documentElement.dataset.wire;
    field.current?.setWireframe(wire);
  }, [wire]);

  // React 18 has no inert prop: set it on the element
  useEffect(() => {
    if (hero.current) (hero.current as HTMLDivElement & { inert: boolean }).inert = !!open;
  }, [open]);

  /* ---- sections: each open section is a history entry, so Back closes it ---- */
  const show = useCallback((m: Section) => {
    sound.thump();
    setOpen(m);
    field.current?.setMode(m);
    field.current?.setStage("panel");
  }, []);
  const hide = useCallback(() => {
    setOpen(null);
    field.current?.highlight(null);
    field.current?.setStage("hero");
    field.current?.setMode("portrait");
  }, []);
  const openSection = useCallback(
    (m: Section) => {
      // one entry for "a section is open": switching sections replaces it
      if (history.state?.px) history.replaceState({ px: 1 }, "", `#${m}`);
      else history.pushState({ px: 1 }, "", `#${m}`);
      show(m);
    },
    [show],
  );
  const close = useCallback(() => {
    if (history.state?.px) return history.back();
    history.replaceState(null, "", location.pathname);
    hide();
  }, [hide]);

  /* ---- material switch: circular reveal from the button ---- */
  const switchMaterial = useCallback(
    (x = window.innerWidth - 40, y = 36) => {
      const next = theme === "dark" ? "light" : "dark";
      const html = document.documentElement;
      sound.swell(next === "light");
      const apply = () => {
        flushSync(() => setTheme(next));
        html.dataset.theme = next;
      };
      const doc = document as any;
      if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const vt = doc.startViewTransition(apply);
      vt.ready.then(() =>
        html.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 900, easing: "cubic-bezier(.65,0,.15,1)", pseudoElement: "::view-transition-new(root)" },
        ),
      );
    },
    [theme, setTheme],
  );

  const toggleSound = useCallback(() => {
    const n = !sound.on;
    sound.set(n);
    setSoundOn(n);
  }, []);

  const copyEmail = useCallback(() => {
    const email = socials.find(s => s.label === "Email")!.handle;
    navigator.clipboard?.writeText(email);
    sound.chime();
    const f = field.current?.focal();
    if (f) field.current?.ripple(f.x, f.y, 1.2);
  }, []);

  /* ---- keyboard ---- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette(p => !p);
        return;
      }
      if (palette) return;
      const typing = (e.target as HTMLElement)?.closest?.("input,textarea,[contenteditable]");
      if (typing) return;
      if (e.key === "Escape" && open) close();
      const n = +e.key;
      if (n >= 1 && n <= SECTIONS.length && !e.metaKey && !e.ctrlKey && !e.altKey) openSection(SECTIONS[n - 1].mode);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [palette, open, close, openSection]);

  /* ---- mobile: touch ripples + tilt ---- */
  useEffect(() => {
    let asked = false;
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      field.current?.tilt(e.gamma / 30, (e.beta - 45) / 30);
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      field.current?.ripple(e.clientX, e.clientY, 0.8);
      const DOE = (window as any).DeviceOrientationEvent;
      if (!asked && DOE && typeof DOE.requestPermission === "function") {
        asked = true;
        DOE.requestPermission()
          .then((r: string) => r === "granted" && window.addEventListener("deviceorientation", onOrient))
          .catch(() => {});
      }
    };
    if (!((window as any).DeviceOrientationEvent?.requestPermission)) window.addEventListener("deviceorientation", onOrient);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("deviceorientation", onOrient);
    };
  }, []);

  /* ---- commands ---- */
  const mod = isMac ? "⌘" : "Ctrl ";
  const commands: Command[] = useMemo(
    () => [
      ...SECTIONS.map((s, i) => ({ id: s.mode, group: "Go to", label: s.label, hint: String(i + 1), run: () => openSection(s.mode) })),
      { id: "home", group: "Go to", label: "Home", hint: "esc", run: close },
      { id: "wire", group: "Inspect", label: "Wireframe: show targets, anchors and boxes", on: wire, run: () => setWire(w => !w) },
      { id: "fps", group: "Inspect", label: "FPS and field stats", on: fps, run: () => setFps(f => !f) },
      { id: "grid", group: "Inspect", label: "Layout grid (12 columns)", on: grid, run: () => setGrid(g => !g) },
      { id: "physics", group: "Inspect", label: "Physics parameters", on: physics, run: () => setPhysics(p => !p) },
      {
        id: "all",
        group: "Inspect",
        label: "Everything behind the curtain",
        run: () => {
          const on = !(wire && fps && grid && physics);
          setWire(on);
          setFps(on);
          setGrid(on);
          setPhysics(on);
        },
      },
      { id: "material", group: "Feel", label: `Material: switch to ${theme === "dark" ? "Drafting paper" : "Studio dark"}`, run: () => switchMaterial() },
      { id: "sound", group: "Feel", label: "Interface sounds", on: soundOn, run: toggleSound },
      { id: "scatter", group: "Feel", label: "Scatter the particles", run: () => field.current?.scatter() },
      { id: "email", group: "Contact", label: "Copy email address", run: copyEmail },
    ],
    [wire, fps, grid, physics, theme, soundOn, openSection, close, switchMaterial, toggleSound, copyEmail],
  );

  const Panel = open === "work" ? WorkPanel : open === "lab" ? LabPanel : open === "toolbox" ? ToolboxPanel : open === "contact" ? ContactPanel : null;

  return (
    <>
      <Head>
        {/* set before first paint so the page never flashes the live site's colours */}
        <script dangerouslySetInnerHTML={{ __html: 'document.documentElement.dataset.proto="1"' }} />
      </Head>

      <Field ref={field} theme={theme} />
      <div className="px-grain" aria-hidden="true" />

      {/* ---------------- top chrome ---------------- */}
      <header className={`px-chrome ${open ? "is-over" : ""}`}>
        <div className="px-crumb">
          {open ? (
            <button onClick={close} className="px-back">
              <span aria-hidden="true">←</span> {profile.name}
              <span className="px-dim"> / {SECTIONS.find(s => s.mode === open)?.label}</span>
            </button>
          ) : (
            <span>
              <b>{profile.fullName}</b>
              <span className="px-dim"> · devkrishna</span>
            </span>
          )}
        </div>
        <div className="px-tools">
          <span className="px-ist" title="My local time (IST)">
            {ist.time} <span className="px-dim">IST</span>
          </span>
          <button className="px-kbd-btn" onClick={() => setPalette(true)} aria-label="Open command palette">
            <kbd>{mod}K</kbd>
          </button>
          <SoundToggle on={soundOn} onToggle={toggleSound} />
          <MaterialToggle theme={theme} onToggle={switchMaterial} />
        </div>
      </header>

      {/* ---------------- hero ---------------- */}
      {/* Layout already renders <main>; inert keeps the hidden hero out of tab order and the a11y tree */}
      <div className={`px-hero ${open ? "is-away" : ""}`} aria-hidden={!!open} ref={hero}>
        <section className="px-hero-copy">
          <h1 className="dk-rise" style={{ ["--i" as string]: 0 }}>
            {thesis.line}
          </h1>
          <p className="dk-rise px-sub" style={{ ["--i" as string]: 1 }}>
            {thesis.sub}
          </p>
          <p className="dk-rise px-role-line" style={{ ["--i" as string]: 2 }}>
            <span className="px-ink">
              {currentRole.role} @ {currentRole.company}
            </span>
            <span className="px-dim">
              {" "}
              · ex-
              {experience
                .slice(1)
                .filter(e => !/founder/i.test(e.role))
                .slice(0, 4)
                .map(e => e.company.split(" ")[0])
                .join(", ")}
            </span>
          </p>

          <nav className="px-nav" aria-label="Sections">
            {SECTIONS.map((s, i) => (
              <a
                key={s.mode}
                href={`#${s.mode}`}
                className="dk-rise"
                style={{ ["--i" as string]: i + 3 }}
                tabIndex={open ? -1 : 0}
                onClick={e => {
                  e.preventDefault();
                  openSection(s.mode);
                }}
                onMouseEnter={() => {
                  field.current?.setMode(s.mode);
                  sound.tick(1 + i * 0.12);
                }}
                onMouseLeave={() => !open && field.current?.setMode("portrait")}
                onFocus={() => field.current?.setMode(s.mode)}
                onBlur={() => !open && field.current?.setMode("portrait")}
              >
                <span className="px-nav-idx">0{i + 1}</span>
                <span className="px-nav-label">{s.label}</span>
                <small>{s.note}</small>
              </a>
            ))}
          </nav>
        </section>

        <footer className="px-foot dk-rise px-dim" style={{ ["--i" as string]: 8 }}>
          © 2023 – {new Date().getFullYear()}
        </footer>
      </div>

      {Panel && <Panel key={open} field={field} />}

      <CursorReticle hidden={!!open} />
      {grid && <GridOverlay />}
      {fps && <StatsHUD field={field} />}
      {physics && <PhysicsPanel field={field} onClose={() => setPhysics(false)} />}
      <CommandPalette open={palette} onClose={() => setPalette(false)} commands={commands} />
    </>
  );
}
