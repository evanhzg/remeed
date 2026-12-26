// What a person lives with and follows: conditions, the measures each one
// suggests, the daily check-in, two questionnaires (PHQ-9, GAD-7) and the
// support plan. Pure and unit-tested; words are in careText.ts, storage in careStore.ts.

export const CONDITIONS = {
  diabetes: { icon: 'water-outline', measures: [] },
  depression: { icon: 'partly-sunny-outline', measures: ['mood', 'energy', 'sleep'] },
  anxiety: { icon: 'leaf-outline', measures: ['anxiety', 'mood', 'sleep'] },
  bipolar: { icon: 'swap-vertical-outline', measures: ['mood', 'energy', 'sleep'] },
  hypertension: { icon: 'speedometer-outline', measures: ['bp', 'pulse'] },
  heart: { icon: 'heart-outline', measures: ['bp', 'pulse', 'weight', 'breath'] },
  asthma: { icon: 'cloud-outline', measures: ['peakflow', 'breath'] },
  migraine: { icon: 'flash-outline', measures: ['headache', 'sleep'] },
  pain: { icon: 'bandage-outline', measures: ['pain', 'energy', 'sleep'] },
  epilepsy: { icon: 'pulse-outline', measures: ['seizures', 'sleep'] },
  digestive: { icon: 'nutrition-outline', measures: ['belly', 'energy', 'weight'] },
  sleep: { icon: 'moon-outline', measures: ['sleep', 'rest', 'energy'] },
  thyroid: { icon: 'thermometer-outline', measures: ['energy', 'weight', 'pulse'] },
  kidney: { icon: 'funnel-outline', measures: ['bp', 'weight'] },
  autoimmune: { icon: 'shield-outline', measures: ['pain', 'energy'] },
  allergy: { icon: 'flower-outline', measures: ['breath'] },
  adhd: { icon: 'shuffle-outline', measures: ['mood', 'energy', 'sleep'] },
  parkinson: { icon: 'hand-left-outline', measures: ['pain', 'sleep', 'mood'] },
  alzheimer: { icon: 'extension-puzzle-outline', measures: ['mood', 'sleep'] },
  other: { icon: 'ellipsis-horizontal', measures: ['energy'] },
} as const satisfies Record<string, { icon: string; measures: readonly string[] }>;
export type ConditionId = keyof typeof CONDITIONS;
export const CONDITION_IDS = Object.keys(CONDITIONS) as ConditionId[];

/**
 * faces: 1–5, drawn. level: 0–10. number: typed. pair: two numbers (blood pressure, stored as sys and dia).
 * `good`: which way is better; undefined when neither is, so nothing is said about it.
 */
export type MeasureDef = { kind: 'faces' | 'level' | 'number' | 'pair'; min: number; max: number; step: number; start: number; unit?: string; good?: 'up' | 'down' };
export const MEASURES = {
  mood: { kind: 'faces', min: 1, max: 5, step: 1, start: 3, good: 'up' },
  energy: { kind: 'level', min: 0, max: 10, step: 1, start: 5, good: 'up' },
  sleep: { kind: 'number', min: 0, max: 24, step: 0.5, start: 7, unit: 'h' },
  rest: { kind: 'level', min: 0, max: 10, step: 1, start: 5, good: 'up' },
  anxiety: { kind: 'level', min: 0, max: 10, step: 1, start: 3, good: 'down' },
  pain: { kind: 'level', min: 0, max: 10, step: 1, start: 3, good: 'down' },
  headache: { kind: 'level', min: 0, max: 10, step: 1, start: 0, good: 'down' },
  breath: { kind: 'level', min: 0, max: 10, step: 1, start: 0, good: 'down' },
  belly: { kind: 'level', min: 0, max: 10, step: 1, start: 0, good: 'down' },
  bp: { kind: 'pair', min: 30, max: 260, step: 1, start: 120, unit: 'mmHg' },
  pulse: { kind: 'number', min: 25, max: 240, step: 1, start: 70, unit: 'bpm' },
  weight: { kind: 'number', min: 2, max: 400, step: 0.1, start: 70, unit: 'kg' },
  temperature: { kind: 'number', min: 33, max: 43, step: 0.1, start: 37, unit: '°C' },
  spo2: { kind: 'number', min: 50, max: 100, step: 1, start: 97, unit: '%' },
  peakflow: { kind: 'number', min: 50, max: 900, step: 10, start: 400, unit: 'L/min' },
  seizures: { kind: 'number', min: 0, max: 99, step: 1, start: 0, good: 'down' },
} as const satisfies Record<string, MeasureDef>;
export type MeasureId = keyof typeof MEASURES;
export const MEASURE_IDS = Object.keys(MEASURES) as MeasureId[];

/** A measure the person made up: a 0–10 level, or a number with its unit. */
export type Custom = { id: string; name: string; kind: 'level' | 'number'; unit?: string };
export type Person = { name: string; phone?: string };
/** "Mon plan de soutien": what to do when things get hard, written while they are not. */
export type Plan = { signs?: string; helps?: string; reasons?: string; people?: Person[] };
/**
 * `conditions` may hold ids this version doesn't know (added by a newer one): they are kept, so that
 * saving here never takes them off the account, and read only through `knownConditions`.
 */
export type Care = { conditions: string[]; /** In the order shown. */ measures: string[]; custom: Custom[]; /** The name of 'other', in their own words. */ other?: string; plan?: Plan };

export type Check = { id: string; kind: 'check'; at: string; values: Record<string, number>; note?: string };
export type TestKind = 'phq9' | 'gad7';
export type TestResult = { id: string; kind: TestKind; at: string; answers: number[] };
export type Track = Check | TestResult;
export const isCheck = (t: Track): t is Check => t.kind === 'check';

export const isCondition = (v: unknown): v is ConditionId => typeof v === 'string' && Object.hasOwn(CONDITIONS, v);
/** An id a newer version may have saved: kept as it is, never shown. */
const UNKNOWN = /^[a-z]{2,20}$/;
/** The conditions this version knows, in the order chosen. */
export const knownConditions = (list: readonly string[] | null | undefined): ConditionId[] => (list ?? []).filter(isCondition);

/** The conditions where the questionnaires and the support plan are offered. */
const MIND: readonly ConditionId[] = ['depression', 'anxiety', 'bipolar'];
export const forMind = (care: Care | null) => knownConditions(care?.conditions).some((id) => MIND.includes(id));
export const testsFor = (care: Care | null): TestKind[] =>
  !care ? [] : [...(care.conditions.some((id) => id === 'depression' || id === 'bipolar') ? (['phq9'] as const) : []), ...(care.conditions.includes('anxiety') ? (['gad7'] as const) : [])];

/** A valid care record from whatever was saved or synced. */
export function cleanCare(raw: unknown): Care | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Care>;
  const custom = (Array.isArray(r.custom) ? r.custom : []).filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && (c.kind === 'level' || c.kind === 'number'));
  const known = (id: unknown) => typeof id === 'string' && (Object.hasOwn(MEASURES, id) || custom.some((c) => c.id === id));
  return {
    conditions: [...new Set((Array.isArray(r.conditions) ? r.conditions : []).filter((id): id is string => isCondition(id) || (typeof id === 'string' && UNKNOWN.test(id) && !(id in Object.prototype))))],
    measures: [...new Set((Array.isArray(r.measures) ? r.measures : []).filter(known))],
    custom,
    ...(typeof r.other === 'string' && r.other ? { other: r.other } : {}),
    ...(r.plan && typeof r.plan === 'object' ? { plan: r.plan } : {}),
  };
}

export const EMPTY_CARE: Care = { conditions: [], measures: [], custom: [] };

/**
 * The person's conditions changed: what they suggest is added, what only a removed one suggested goes. Own choices stay,
 * and so do the ids this version doesn't know (it can't show them, so it can't have taken them off).
 */
export function withConditions(care: Care | null, chosen: readonly string[]): Care {
  const base = care ?? EMPTY_CARE;
  const conditions = [...new Set([...knownConditions(chosen), ...base.conditions.filter((id) => !isCondition(id))])];
  const suggests = (list: readonly string[]) => new Set<string>(knownConditions(list).flatMap((id) => CONDITIONS[id].measures));
  const before = suggests(base.conditions);
  const after = suggests(conditions);
  const kept = base.measures.filter((m) => !before.has(m) || after.has(m));
  const added = [...after].filter((m) => !before.has(m) && !kept.includes(m));
  return { ...base, conditions, measures: [...kept, ...added] };
}

export const defOf = (id: string, custom: Custom[]): MeasureDef | null => {
  if (Object.hasOwn(MEASURES, id)) return MEASURES[id as MeasureId];
  const c = custom.find((x) => x.id === id);
  if (!c) return null;
  return c.kind === 'level' ? { kind: 'level', min: 0, max: 10, step: 1, start: 5 } : { kind: 'number', min: 0, max: 100_000, step: 1, start: 0, unit: c.unit };
};

/** The keys a measure is stored under. */
export const keysOf = (id: string): string[] => (id === 'bp' ? ['sys', 'dia'] : [id]);

/** Blood pressure needs both numbers, the first above the second. */
export const pairOk = (v: Record<string, number>) => (v.sys === undefined && v.dia === undefined) || (v.sys !== undefined && v.dia !== undefined && v.sys > v.dia);

/* ---------- Days ---------- */

const pad = (n: number) => String(n).padStart(2, '0');
/** The person's own calendar day of a moment. */
export const dayOf = (at: string | number | Date) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/** The last `n` days, oldest first, today last. Counted on the calendar, so a clock change loses none. */
export function lastDays(n: number, now: number): string[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (n - 1 - i));
    return dayOf(d);
  });
}

export type Point = { day: string; value: number | null; count: number };

/** One value per day: the average of that day's, or null when there is none. */
export function series(checks: Check[], key: string, days: string[]): Point[] {
  const at = new Map<string, number[]>();
  for (const c of checks) {
    const v = c.values[key];
    if (typeof v !== 'number') continue;
    const d = dayOf(c.at);
    const list = at.get(d);
    if (list) list.push(v);
    else at.set(d, [v]);
  }
  return days.map((day) => {
    const list = at.get(day) ?? [];
    return { day, count: list.length, value: list.length ? list.reduce((a, b) => a + b, 0) / list.length : null };
  });
}

export type Summary = { avg: number; min: number; max: number; days: number; /** Against the same number of days before; null with fewer than 3 days on either side. */ change: number | null };

/** The `n` last days of a measure, beside the `n` before. Null without any value. */
export function summary(checks: Check[], key: string, n: number, now: number): Summary | null {
  const all = series(checks, key, lastDays(n * 2, now));
  const values = (list: Point[]) => list.flatMap((p) => (p.value === null ? [] : [p.value]));
  const cur = values(all.slice(n));
  const prev = values(all.slice(0, n));
  if (!cur.length) return null;
  const avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  return { avg: avg(cur), min: Math.min(...cur), max: Math.max(...cur), days: cur.length, change: cur.length >= 3 && prev.length >= 3 ? avg(cur) - avg(prev) : null };
}

export const checksToday = (checks: Check[], now: number) => checks.filter((c) => dayOf(c.at) === dayOf(now));

/** A hard week: mood noted on 4 of the last 7 days or more, and low on average. Said gently, once the person opens the app. */
export function lowSpell(checks: Check[], now: number): boolean {
  const v = series(checks, 'mood', lastDays(7, now)).flatMap((p) => (p.value === null ? [] : [p.value]));
  return v.length >= 4 && v.reduce((a, b) => a + b, 0) / v.length <= 2;
}

/* ---------- Questionnaires ---------- */

/** Where each band starts; its words are in careText.ts. */
export const BANDS: Record<TestKind, readonly number[]> = { phq9: [0, 5, 10, 15, 20], gad7: [0, 5, 10, 15] };
export const ITEMS: Record<TestKind, number> = { phq9: 9, gad7: 7 };
export const TEST_EVERY_DAYS = 14;

export const score = (answers: number[]) => answers.reduce((a, b) => a + b, 0);
export const band = (kind: TestKind, total: number) => BANDS[kind].reduce((b, from, i) => (total >= from ? i : b), 0);
export const maxScore = (kind: TestKind) => ITEMS[kind] * 3;
export const complete = (kind: TestKind, answers: (number | undefined)[]): answers is number[] =>
  answers.length === ITEMS[kind] && Array.from(answers).every((a) => typeof a === 'number' && Number.isInteger(a) && a >= 0 && a <= 3);

/** PHQ-9's ninth question, thoughts of death or self-harm: any answer but "never" puts help first, whatever the total. */
export const needsHelp = (r: Pick<TestResult, 'kind' | 'answers'>) => r.kind === 'phq9' && (r.answers[8] ?? 0) > 0;

export const resultsOf = (tracks: Track[], kind: TestKind): TestResult[] => tracks.filter((t): t is TestResult => t.kind === kind).sort((a, b) => b.at.localeCompare(a.at));

/** Days until the questionnaire makes sense again (it asks about two weeks); 0 when it can be filled in. */
export function testWait(tracks: Track[], kind: TestKind, now: number): number {
  const last = resultsOf(tracks, kind)[0];
  if (!last) return 0;
  const noon = (t: string | number) => new Date(t).setHours(12, 0, 0, 0);
  return Math.max(0, TEST_EVERY_DAYS - Math.round((noon(now) - noon(last.at)) / 86_400_000));
}

/** Digits and a leading +, for a tel: link; '' when it can't be called. */
export function telOf(phone: string | undefined): string {
  const t = (phone ?? '').replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
  return t.replace('+', '').length >= 2 ? t : '';
}
