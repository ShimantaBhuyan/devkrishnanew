/**
 * Copy and derived data for the /prototype landing page.
 * Everything here is drawn from data/experience.ts, data/projects.ts and data/skills.ts —
 * the numbers are the ones already written there, just pulled forward.
 */
import { experience, type Experience } from "../../data/experience";
import { projectList, type PROJECT_TYPE } from "../../data/projects";

export const thesis = {
  line: "I build products from the database to the pixels.",
  sub: "Founding engineer, twice. I take products from zero to production, then stay close to the customer and the pager.",
};

export type Metric = { v: string; l: string };
export type DiagramNode = { name: string; note: string };
export type Diagram = { columns: { title: string; nodes: DiagramNode[] }[]; footnote?: string };
export type WorkDetail = {
  oneLine?: string;
  metrics: Metric[];
  diagram?: Diagram;
  decisions?: string[];
};

export const workDetail: Record<string, WorkDetail> = {
  "Original Pictures": {
    oneLine: "Took the flagship AI assistant from a single-tenant consumer app to a multi-tenant, white-label platform in production.",
    metrics: [
      { v: "58%", l: "of merged PRs (275 of 471) on the flagship" },
      { v: "~6 wks", l: "to multi-tenant production, zero downtime" },
      { v: "~95", l: "tables under forced row-level security" },
      { v: "87", l: "database-backed feature flags, no redeploys" },
    ],
    diagram: {
      columns: [
        {
          title: "Clients",
          nodes: [{ name: "iOS · Android · Web", note: "one Expo codebase, per-tenant native apps" }],
        },
        {
          title: "Edge",
          nodes: [{ name: "CloudFront", note: "multi-tenant routing, custom domains with DNS verification" }],
        },
        {
          title: "API",
          nodes: [
            { name: "Fastify", note: "request-scoped tenant context, 5-role RBAC, append-only audit log" },
            { name: "Control Center", note: "87 flags, per-user and percentage targeting" },
          ],
        },
        {
          title: "Services",
          nodes: [
            { name: "Postgres", note: "forced RLS on ~95 tables, first regional cell (Canada)" },
            { name: "LLM gateway", note: "multi-intent router, BYOK per tenant, circuit breakers" },
            { name: "Workers sandboxes", note: "agent harness v2, replaced E2B" },
            { name: "Stripe", note: "Connect, Tax, wallet credit ledger, EN 16931 e-invoices" },
          ],
        },
      ],
      footnote: "Simplified. The real thing also carries C2PA provenance, moderation on every generation path and an MCP admin tool.",
    },
    decisions: [
      "Shipped multi-tenancy in phases behind feature flags instead of one cutover: about six weeks to production, with no downtime for existing users.",
      "Tenant isolation lives in the database as well as the app. Forced row-level security and a cross-tenant leak test suite mean one missed filter can't leak data.",
      "Fail closed: the server refuses to boot if an admin route has no permission tag, and a tenant's own AI key never falls back to the platform key.",
      "Moved generative UI off a third-party service onto the in-house LLM gateway before that service shut down.",
    ],
  },
  Sprinto: {
    oneLine: "Platform and SpecialOps engineering on an AI-native compliance and risk platform.",
    metrics: [],
  },
  "Tunnel Platforms": {
    oneLine: "Designed and built the whole accounts-payable automation system, from the ERP to the bank file.",
    metrics: [
      { v: "$2M+", l: "in payments processed in a single week" },
      { v: "~80%", l: "unit test coverage after the clean-architecture refactor" },
      { v: "SOC 2", l: "Type 2 infrastructure and processes" },
    ],
    diagram: {
      columns: [
        { title: "Source", nodes: [{ name: "On-prem ERP", note: "the customer's books" }] },
        { title: "Sync", nodes: [{ name: "ERP connector", note: "syncs on-premise ERP data to Tunnel" }] },
        {
          title: "Core",
          nodes: [
            { name: "Go + C# services", note: "payment facilitation, clean architecture" },
            { name: "React SPA", note: "in-browser CSV / Excel file mapper" },
          ],
        },
        { title: "Out", nodes: [{ name: "Bank files", note: "CSV, flat-file and EDI payment files" }] },
      ],
      footnote: "Infrastructure on AWS and DigitalOcean.",
    },
    decisions: [
      "One generic file mapper instead of per-customer import code: any CSV or Excel file maps to a configurable destination dataset.",
      "Refactored the backend to clean architecture with about 80% unit coverage while the product was live.",
      "SOC 2 Type 2 infrastructure and processes from the founding stage, not bolted on later.",
    ],
  },
  tellmeaboutyourself: {
    metrics: [{ v: "100+", l: "reports generated before it was acquired" }],
  },
  "Jupiter Money": {
    oneLine: "Led the personal finance vertical for a million-strong customer base.",
    metrics: [
      { v: "22%", l: "faster web app load and performance metrics" },
      { v: "1M+", l: "customers on the revamped money tab" },
    ],
  },
  Swiggy: {
    oneLine: "Co-owned the restaurant partner web app serving millions.",
    metrics: [
      { v: "~80%", l: "of partner users on the CMS-powered homepage" },
      { v: "+15%", l: "Lighthouse scores, with an accessibility focus" },
      { v: "MVP", l: "award for the monorepo migration" },
    ],
  },
  AVEVA: {
    oneLine: "Shipped a modern UI for the enterprise product's major release, early.",
    metrics: [
      { v: "+12%", l: "code coverage" },
      { v: "−11%", l: "load time" },
    ],
  },
};

export const detailFor = (e: Experience): WorkDetail =>
  workDetail[e.company] ?? { oneLine: e.summary ?? e.highlights?.[0] ?? "", metrics: [] };

/** Every bullet written for a role, flattened. */
export const notesFor = (e: Experience): string[] => [
  ...(e.highlights ?? []),
  ...(e.groups ?? []).flatMap(g => g.items),
];

/** Every project gets a window in the Lab (and a floating card in the field), in the live /projects order. */
export const labProjects: PROJECT_TYPE[] = projectList;
/** Builds whose live site can run inside a window ("Run here"). The rest open in a new tab. */
const RUNNABLE = new Set(["mapToPoster", "excelStatement", "eli5", "contrast-analyser", "strategyqr", "digit-recognition"]);
export const canRun = (p: PROJECT_TYPE) => !!p.link && RUNNABLE.has(p.id);

/* ------------------------------------------------------------------
 * Toolbox: which roles and projects mention a skill
 * ------------------------------------------------------------------ */
type Term = string | RegExp;
const ALIASES: Record<string, Term[]> = {
  React: [/\bReact\b(?! Native)/],
  JavaScript: ["JavaScript"],
  Go: [/\bGo\b/],
  SQL: [/\bSQL\b/, "Postgres"],
  HTML: [/\bHTML\b/],
  CSS: [/\bCSS\b/],
  "Node.js": ["Node.js", "Fastify"],
  "Row-level security": ["row-level security", /\bRLS\b/],
  "Zero-downtime migrations": ["no downtime", "zero-downtime", "zero downtime"],
  REST: [/\bREST\b/, /\bAPIs?\b/],
  Webhooks: ["webhook", "webhooks"],
  "LLM orchestration": [/\bLLMs?\b/, "GPT"],
  "Multi-model routing": ["router", "model choice", "model families", "multi-LLM"],
  "Agent harnesses": ["agent harness"],
  "Deep research": ["deep research"],
  "MCP & OAuth 2.1": [/\bMCP\b/, "OAuth"],
  Evals: [/\bevals?\b/i],
  "Diffusion models": ["diffusion", "media-generation", "image generation"],
  "Multi-tenancy": ["multi-tenant", "tenant"],
  Docker: ["Docker", "container"],
  "Stripe (Billing, Connect, Tax)": ["Stripe"],
  "C2PA / Content Credentials": ["C2PA", "Content Credentials"],
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const toRegex = (t: Term) =>
  typeof t === "string" ? new RegExp(`(?<![\\w])${esc(t)}(?![\\w])`, t.length <= 3 ? "" : "i") : t;

export const termsFor = (skill: string): RegExp[] => {
  if (ALIASES[skill]) return ALIASES[skill].map(toRegex);
  const head = skill.split(" (")[0];
  const inner = skill.match(/\(([^)]+)\)/)?.[1].split(/,\s*/) ?? [];
  return [head, ...inner].map(toRegex);
};

export type Use = { source: string; kind: "work" | "project"; index: number; lines: string[]; count: number };

const corpus = [
  ...experience.map((e, index) => ({
    source: e.company,
    kind: "work" as const,
    index,
    lines: [e.summary ?? "", ...notesFor(e), e.stack ? `Stack: ${e.stack.join(", ")}` : ""].filter(Boolean),
  })),
  ...projectList.map((p, index) => ({
    source: p.title,
    kind: "project" as const,
    index,
    lines: [p.subheading, ...p.description.split(/\n+/)].map(s => s.trim()).filter(Boolean),
  })),
];

export function usesOf(skill: string): Use[] {
  const res = termsFor(skill);
  const out: Use[] = [];
  for (const doc of corpus) {
    const hits = doc.lines.filter(l => res.some(r => r.test(l)));
    if (hits.length) out.push({ source: doc.source, kind: doc.kind, index: doc.index, lines: hits.slice(0, 3), count: hits.length });
  }
  return out.sort((a, b) => b.count - a.count);
}

/** Split a line into plain and matched parts, for <mark>-ing the skill in a snippet. */
export function markParts(line: string, skill: string): { text: string; hit: boolean }[] {
  const res = termsFor(skill);
  const ranges: [number, number][] = [];
  for (const r of res) {
    const g = new RegExp(r.source, r.flags.includes("g") ? r.flags : r.flags + "g");
    let m: RegExpExecArray | null;
    while ((m = g.exec(line))) {
      ranges.push([m.index, m.index + m[0].length]);
      if (!m[0].length) g.lastIndex++;
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const parts: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (const [s, e] of ranges) {
    if (s < at) continue;
    if (s > at) parts.push({ text: line.slice(at, s), hit: false });
    parts.push({ text: line.slice(s, e), hit: true });
    at = e;
  }
  if (at < line.length) parts.push({ text: line.slice(at), hit: false });
  return parts;
}

export const intents = [
  { id: "build", label: "Build something", subject: "Let's build something", body: "Hi Shimanta,\n\nI'm working on …\n\n" },
  { id: "advisory", label: "Advisory", subject: "Advisory", body: "Hi Shimanta,\n\nI'd love your take on …\n\n" },
  { id: "hi", label: "Just saying hi", subject: "Hi from your site", body: "Hi Shimanta,\n\n" },
];
