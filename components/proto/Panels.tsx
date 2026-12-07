import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type PointerEvent as RPointerEvent,
  type MouseEvent as RMouseEvent,
} from "react";
import { experience, type Experience } from "../../data/experience";
import { skills } from "../../data/skills";
import { socials } from "../../data/site";
import type { FieldHandle } from "./Field";
import { canRun, detailFor, intents, labProjects, markParts, notesFor, usesOf, type Diagram } from "./content";
import { sound } from "./sound";

type FieldRef = RefObject<FieldHandle>;

/* ------------------------------------------------------------------
 * Shell: transparent header strip (the field shows through), then a solid body.
 * Scrolling the body kicks the particles, so the header reacts to momentum.
 * ------------------------------------------------------------------ */
export function PanelShell({
  field,
  title,
  lede,
  aside,
  centered,
  children,
}: {
  field: FieldRef;
  title: string;
  lede: string;
  /** Center the content in one reading column (Contact). */
  centered?: boolean;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const last = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const f = field.current;
    return () => f?.setVisible(true);
  }, [field]);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="px-panel"
      role="dialog"
      aria-label={title}
      onScroll={e => {
        const el = e.currentTarget;
        const y = el.scrollTop;
        const d = y - last.current;
        last.current = y;
        // once the solid body covers the header strip, the field is hidden: let it sleep
        const head = (el.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0;
        const seen = y < head;
        field.current?.setVisible(seen);
        if (seen) field.current?.nudge(0, Math.max(-1.5, Math.min(1.5, -d * 0.04)));
      }}
    >
      <div className="px-panel-head" aria-hidden="true" />
      <div className={`px-panel-body ${centered ? "is-centered" : ""}`}>
        <header className="px-panel-title">
          <div>
            <h1>{title}</h1>
            <p className="px-panel-lede">{lede}</p>
          </div>
          {aside}
        </header>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
 * Work: Executive summary ↔ Under the hood
 * ------------------------------------------------------------------ */
export function WorkPanel({ field }: { field: FieldRef }) {
  const [view, setView] = useState<"exec" | "hood">("exec");
  return (
    <PanelShell
      field={field}
      title="Work"
      lede={`${experience.length} roles, ${experience[experience.length - 1].start.split(" ")[1]} to now.`}
      aside={
        <div className="px-seg" role="tablist" aria-label="View">
          {(
            [
              ["exec", "Executive summary"],
              ["hood", "Under the hood"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              role="tab"
              aria-selected={view === k}
              onClick={() => {
                setView(k);
                sound.tick(k === "hood" ? 0.8 : 1.2);
              }}
            >
              {l}
            </button>
          ))}
        </div>
      }
    >
      <ol className="px-roles">
        {experience.map((e, i) => (
          <li
            key={e.company}
            className="px-role"
            onMouseEnter={() => field.current?.highlight(i)}
            onMouseLeave={() => field.current?.highlight(null)}
            onFocus={() => field.current?.highlight(i)}
          >
            <div className="px-role-meta">
              <h2>
                {e.url ? (
                  <a href={e.url} target="_blank" rel="noopener noreferrer">
                    {e.company}
                  </a>
                ) : (
                  e.company
                )}
              </h2>
              <p>{e.role}</p>
              <p className="px-dim">
                {e.start} – {e.end ?? "now"}
              </p>
            </div>
            <div className="px-role-body" key={view}>
              {view === "exec" ? <Exec e={e} /> : <Hood e={e} />}
            </div>
          </li>
        ))}
      </ol>
    </PanelShell>
  );
}

function Exec({ e }: { e: Experience }) {
  const d = detailFor(e);
  return (
    <div className="px-fade">
      {d.oneLine && <p className="px-lede">{d.oneLine}</p>}
      {d.metrics.length > 0 && (
        <ul className="px-facts">
          {d.metrics.map(m => (
            <li key={m.l}>
              <b>{m.v}</b> {m.l}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Hood({ e }: { e: Experience }) {
  const d = detailFor(e);
  const notes = notesFor(e);
  return (
    <div className="px-fade">
      {d.diagram && <SystemDiagram d={d.diagram} />}
      {d.decisions && (
        <>
          <h3 className="px-h3">Decisions and trade-offs</h3>
          <ul className="px-list">
            {d.decisions.map(x => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </>
      )}
      {!d.diagram && (
        <>
          <h3 className="px-h3">Build notes</h3>
          <ul className="px-list">
            {notes.map(x => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </>
      )}
      {e.stack && (
        <ul className="px-chips px-chips-static" aria-label="Stack">
          {e.stack.map(s => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SystemDiagram({ d }: { d: Diagram }) {
  return (
    <figure className="px-diagram">
      <div className="px-diagram-cols">
        {d.columns.map((c, i) => (
          <div key={c.title} className="px-diagram-col" style={{ ["--i" as string]: i }}>
            <span className="px-diagram-title">{c.title}</span>
            {c.nodes.map(n => (
              <div key={n.name} className="px-node">
                <b>{n.name}</b>
                <span>{n.note}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {d.footnote && <figcaption>{d.footnote}</figcaption>}
    </figure>
  );
}

/* ------------------------------------------------------------------
 * Lab: draggable mini-windows; the live ones run in a frame
 * ------------------------------------------------------------------ */
type Win = { x: number; y: number; z: number };

export function LabPanel({ field }: { field: FieldRef }) {
  const desk = useRef<HTMLDivElement>(null);
  const [wins, setWins] = useState<Win[]>([]);
  const [running, setRunning] = useState<Record<string, boolean>>({});
  const [mobile, setMobile] = useState(false);
  const top = useRef(10);
  const drag = useRef<{ i: number; dx: number; dy: number } | null>(null);

  useEffect(() => {
    const w = desk.current?.clientWidth ?? 1000;
    setMobile(w < 700);
    const cols = w > 1100 ? 3 : 2;
    const cw = w / cols;
    setWins(
      labProjects.map((_, i) => ({
        x: (i % cols) * cw + ((i * 37) % 28),
        y: Math.floor(i / cols) * 360 + ((i * 53) % 34),
        z: i,
      })),
    );
  }, []);

  const raise = (i: number) => setWins(ws => ws.map((w, k) => (k === i ? { ...w, z: ++top.current } : w)));

  const onDown = (i: number, e: RPointerEvent<HTMLDivElement>) => {
    if (mobile || (e.target as HTMLElement).closest("button,a")) return;
    raise(i);
    const w = wins[i];
    drag.current = { i, dx: e.clientX - w.x, dy: e.clientY - w.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    sound.tick(0.7);
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const maxX = (desk.current?.clientWidth ?? 1000) - 120;
    setWins(ws =>
      ws.map((w, k) =>
        k === d.i ? { ...w, x: Math.max(-40, Math.min(maxX, e.clientX - d.dx)), y: Math.max(0, e.clientY - d.dy) } : w,
      ),
    );
  };
  const onUp = () => {
    if (drag.current) sound.tick(0.6);
    drag.current = null;
  };

  const deskH = Math.max(700, ...wins.map(w => w.y + 380));

  return (
    <PanelShell
      field={field}
      title="Lab"
      lede="Things I ship on weekends. Drag the windows around, and run the live ones right here."
    >
      <div ref={desk} className={`px-desk ${mobile ? "is-flow" : ""}`} style={mobile ? undefined : { height: deskH }}>
        {labProjects.map((p, i) => {
          const w = wins[i];
          const live = !!running[p.id];
          return (
            <article
              key={p.id}
              className={`px-win ${live ? "is-live" : ""}`}
              style={!mobile && w ? { transform: `translate(${w.x}px, ${w.y}px)`, zIndex: w.z } : undefined}
              onPointerDown={() => raise(i)}
              onMouseEnter={() => field.current?.highlight(i)}
              onMouseLeave={() => field.current?.highlight(null)}
            >
              <div className="px-win-bar" onPointerDown={e => onDown(i, e)} onPointerMove={onMove} onPointerUp={onUp}>
                <span className="px-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <b>{p.title}</b>
                <span className="px-win-actions">
                  {canRun(p) && (
                    <button
                      onClick={() => {
                        setRunning(r => ({ ...r, [p.id]: !r[p.id] }));
                        sound.tick(1.3);
                      }}
                    >
                      {live ? "Stop" : "Run here"}
                    </button>
                  )}
                  {p.link && (
                    <a
                      href={p.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${p.title} in a new tab`}
                    >
                      ↗
                    </a>
                  )}
                </span>
              </div>
              <div className="px-win-view">
                {live ? (
                  <iframe
                    src={p.link}
                    title={p.title}
                    loading="lazy"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.img} alt="" draggable={false} />
                )}
              </div>
              <p className="px-win-sub">
                {p.subheading}{" "}
                <Link href={p.to} className="px-more">
                  Notes →
                </Link>
              </p>
            </article>
          );
        })}
      </div>
      <p className="px-dim px-small">If a build refuses to load in a frame, its site blocks embedding: use ↗.</p>
    </PanelShell>
  );
}

/* ------------------------------------------------------------------
 * Toolbox: tools mapped to the problems they solved
 * ------------------------------------------------------------------ */
export function ToolboxPanel({ field }: { field: FieldRef }) {
  const [sel, setSel] = useState("Multi-tenancy");
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    skills.forEach(g => g.items.forEach(s => (m[s] = usesOf(s).length)));
    return m;
  }, []);
  const uses = useMemo(() => usesOf(sel), [sel]);
  const selGroup = skills.findIndex(g => g.items.includes(sel));

  useEffect(() => {
    field.current?.highlight(selGroup);
  }, [selGroup, field]);

  return (
    <PanelShell field={field} title="Toolbox" lede="Pick a tool to see where it shipped.">
      <div className="px-toolbox">
        <div className="px-groups">
          {skills.map((g, j) => (
            <section
              key={g.name}
              onMouseEnter={() => field.current?.highlight(j)}
              onMouseLeave={() => field.current?.highlight(selGroup)}
            >
              <h2 className="px-h3">{g.name}</h2>
              <ul className="px-chips">
                {g.items.map(s => (
                  <li key={s}>
                    {counts[s] > 0 ? (
                      <button
                        aria-pressed={sel === s}
                        onClick={() => {
                          setSel(s);
                          sound.tick(1.1);
                        }}
                      >
                        {s}
                        <small>{counts[s]}</small>
                      </button>
                    ) : (
                      // not written up in a role or project: listed, but nothing to open
                      <span className="px-chip-plain">{s}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        {uses.length > 0 && (
          <aside className="px-uses" aria-live="polite">
            <p className="px-h3">Where it shipped</p>
            <h2>{sel}</h2>
            <ol key={sel}>
              {uses.map((u, k) => (
                <li key={u.source} className="px-fade" style={{ animationDelay: `${k * 50}ms` }}>
                  <p className="px-use-src">
                    <b>{u.source}</b>
                    <span>
                      {u.kind === "work" ? "role" : "project"} · {u.count} mention{u.count > 1 ? "s" : ""}
                    </span>
                  </p>
                  {u.lines.map(l => (
                    <p key={l} className="px-use-line">
                      {markParts(l, sel).map((pt, n) =>
                        pt.hit ? <mark key={n}>{pt.text}</mark> : <span key={n}>{pt.text}</span>,
                      )}
                    </p>
                  ))}
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>
    </PanelShell>
  );
}

/* ------------------------------------------------------------------
 * Contact
 * ------------------------------------------------------------------ */
const EMAIL = socials.find(s => s.label === "Email")!.handle;

export function useIST() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!now) return { time: "--:--", hour: 12, seconds: "--" };
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? "00";
  return { time: `${get("hour")}:${get("minute")}`, seconds: get("second"), hour: +get("hour") };
}

export function ContactPanel({ field }: { field: FieldRef }) {
  const [copied, setCopied] = useState(false);
  const [intent, setIntent] = useState(intents[0].id);
  const ist = useIST();
  const awake = ist.hour >= 9 && ist.hour < 23;
  const chosen = intents.find(i => i.id === intent)!;
  const mailto = `mailto:${EMAIL}?subject=${encodeURIComponent(chosen.subject)}&body=${encodeURIComponent(chosen.body)}`;

  const copy = async (e: RMouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    try {
      await navigator.clipboard.writeText(EMAIL);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = EMAIL;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    sound.chime();
    const f = field.current?.focal();
    if (f) field.current?.ripple(f.x, f.y, 1.4);
    field.current?.ripple(r.left + r.width / 2, r.top + r.height / 2, 0.6);
    setTimeout(() => setCopied(false), 2200);
  };

  return (
    <PanelShell
      field={field}
      title="Say hello"
      centered
      lede="For brainstorming, collaborations, or anything else. DMs and email both work."
    >
      <p className="px-clock">
        <span className="px-clock-time">
          {ist.time}
          <small>:{ist.seconds}</small>
        </span>
        <span className="px-dim">
          IST, my local time · {awake ? "likely awake" : "likely asleep, replies in the morning"}
        </span>
      </p>

      <ul className="px-socials">
        {socials.map(s => {
          const mail = s.href.startsWith("mailto:");
          return (
            <li key={s.label} className={mail ? "is-mail" : undefined}>
              <a href={s.href} target={mail ? undefined : "_blank"} rel="noopener noreferrer">
                <span className="px-social-name">
                  <SocialIcon label={s.label} />
                  {s.label}
                </span>
                <span className="px-social-handle">
                  {s.handle} <span aria-hidden="true">↗</span>
                </span>
              </a>
              {mail && (
                <button className={`px-copy ${copied ? "is-done" : ""}`} onClick={copy} aria-label="Copy email address">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12.5l4.2 4.2L19 7" />
                  </svg>
                  <span aria-hidden="true">{copied ? "Copied" : "Copy"}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="px-sr" role="status">
        {copied ? "Email address copied" : ""}
      </p>

      <fieldset className="px-intent">
        <legend>Writing an email? Start from</legend>
        <div className="px-seg">
          {intents.map(i => (
            <button
              key={i.id}
              type="button"
              aria-pressed={intent === i.id}
              onClick={() => {
                setIntent(i.id);
                sound.tick(1.2);
              }}
            >
              {i.label}
            </button>
          ))}
        </div>
        <a className="px-cta" href={mailto}>
          Write “{chosen.subject}” <span aria-hidden="true">→</span>
        </a>
      </fieldset>
    </PanelShell>
  );
}

/* Brand marks for the contact rows (paths from Simple Icons, CC0), plus a plain envelope. */
const ICONS: Record<string, string> = {
  "X / Twitter":
    "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z",
  GitHub:
    "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
  LinkedIn:
    "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z",
  Pinterest:
    "M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.72-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.6 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.41 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.099.12.112.225.085.345-.09.375-.293 1.199-.334 1.363-.053.225-.172.271-.401.165-1.495-.69-2.433-2.878-2.433-4.646 0-3.776 2.748-7.252 7.92-7.252 4.158 0 7.392 2.967 7.392 6.923 0 4.135-2.607 7.462-6.233 7.462-1.214 0-2.354-.629-2.758-1.379l-.749 2.848c-.269 1.045-1.004 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.607 0 11.985-5.365 11.985-11.987C23.97 5.39 18.592.026 11.985.026L12.017 0z",
};

function SocialIcon({ label }: { label: string }) {
  const d = ICONS[label];
  return (
    <svg className="px-social-icon" viewBox="0 0 24 24" aria-hidden="true">
      {d ? (
        <path d={d} fill="currentColor" />
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2.5" y="4.5" width="19" height="15" rx="2" />
          <path d="M3 6l9 7 9-7" />
        </g>
      )}
    </svg>
  );
}
