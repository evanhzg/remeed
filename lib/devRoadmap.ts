/**
 * The roadmap a preview build shows (components/dev/Roadmap.tsx): reading the live file
 * and the bundled copy, and the ticks of "What to test". Only the preview bundle imports it.
 * Anything missing or unknown in the file is tolerated; only another `schema` is refused.
 */
export type Finding = { id: string; title: string; severity: string };
export type Item = {
  key: string;
  title: string;
  stage: string;
  label: string;
  next: string;
  pr: number | null;
  repo: string;
  ci: string;
  head: string;
  dev: string;
  findings: Finding[];
};
export type Milestone = { milestone: string; findings: Finding[] };
export type Phase = { id: string; title: string; goal: string; items: Item[]; backlog: Milestone[] };
export type Test = { id: string; where: string; version: string; date: string; pr: number | null; title: string; summary: string; steps: string[]; limits: string[] };
export type Roadmap = {
  generatedAt: string;
  totals: { prs: number; live: number; findings: number; findingsShipped: number };
  waiting: string[];
  active: Item[];
  phases: Phase[];
  extras: Item[];
  decisions: { id: string; text: string }[];
  whatToTest: Test[];
};

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const prOf = (v: unknown): number | null => (num(v) > 0 ? num(v) : null);
/** A line of text, given as such or as an object holding one. */
const line = (v: unknown): string => {
  const o = obj(v);
  return str(v) || str(o.text) || str(o.title) || str(o.label) || str(o.question);
};
const lines = (v: unknown): string[] => arr(v).map(line).filter(Boolean);

const finding = (v: unknown): Finding => ({ id: str(obj(v).id), title: str(obj(v).title), severity: str(obj(v).severity) });

const item = (v: unknown, i: number): Item => {
  const o = obj(v);
  return {
    key: str(o.key) || `#${i}`,
    title: str(o.title),
    stage: str(o.stage),
    label: str(o.label) || str(o.stageName),
    next: str(o.next),
    pr: prOf(o.pr),
    // Only "owner/name" goes into a GitHub address.
    repo: /^[\w.-]+\/[\w.-]+$/.test(str(o.repo)) ? str(o.repo) : '',
    ci: str(o.ci),
    head: str(o.head),
    dev: str(o.dev),
    findings: arr(o.findings).map(finding),
  };
};

/** null: not a roadmap (nginx answers a missing file with the app's own page, say). */
export function parseRoadmap(data: unknown): Roadmap | null {
  const o = obj(data);
  if (o.schema !== 1 || !Array.isArray(o.phases) || Number.isNaN(Date.parse(str(o.generatedAt)))) return null;
  const totals = obj(o.totals);
  return {
    generatedAt: str(o.generatedAt),
    totals: { prs: num(totals.prs), live: num(totals.live), findings: num(totals.findings), findingsShipped: num(totals.findingsShipped) },
    waiting: lines(o.waiting),
    active: arr(o.active).map(item),
    phases: arr(o.phases).map((v, i) => {
      const p = obj(v);
      return {
        id: str(p.id) || `#${i}`,
        title: str(p.title),
        goal: str(p.goal),
        items: arr(p.items).map(item),
        backlog: arr(p.backlog).map((b) => ({ milestone: str(obj(b).milestone), findings: arr(obj(b).findings).map(finding) })),
      };
    }),
    extras: arr(o.extras).map(item),
    decisions: arr(o.decisions).map((d) => ({ id: str(obj(d).id), text: line(d) })),
    // Newest first: by date, and in the file's order within a day.
    whatToTest: arr(o.whatToTest)
      .map((v, i) => {
        const t = obj(v);
        return {
          id: str(t.id) || `#${i}`,
          where: str(t.where),
          version: str(t.version),
          date: str(t.date),
          pr: prOf(t.pr),
          title: str(t.title),
          summary: str(t.summary),
          steps: lines(t.steps),
          limits: lines(t.limits),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date)),
  };
}

/** Where an item is on Plan, Build, Review, Merge, Live: the step under way (0 to 4), 5 once live, -1 not started or unknown. */
export function stepOf(stage: string): number {
  const s = stage.toLowerCase();
  if (/^(merged|live|shipped|done)/.test(s)) return 5;
  if (/^(merg|ready|waiting)/.test(s)) return 3;
  if (/^(review|qa|fix|blocked)/.test(s)) return 2;
  if (/^(build|ci)/.test(s)) return 1;
  if (/^plan/.test(s)) return 0;
  return -1;
}

export const shipped = (i: Item) => stepOf(i.stage) === 5;

/** Ticked steps of one "What to test" entry, as their own words: a step added or moved keeps the others' ticks. */
export type Ticks = Record<string, string[]>;
export const TICKS_KEY = 'remeed-dev-ticks';

export function parseTicks(saved: string | null): Ticks {
  try {
    return Object.fromEntries(Object.entries(obj(JSON.parse(saved ?? '{}'))).map(([id, v]) => [id, arr(v).map(str)]));
  } catch {
    return {};
  }
}

export function toggleTick(ticks: Ticks, id: string, step: string): Ticks {
  const had = ticks[id] ?? [];
  return { ...ticks, [id]: had.includes(step) ? had.filter((s) => s !== step) : [...had, step] };
}
