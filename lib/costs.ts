// Health costs and their refunds: what was paid, what the Assurance Maladie (Sécu) and the
// mutuelle should give back, and what came in. Amounts in cents. Pure, unit-tested;
// storage in costsStore.ts, synced as settings/costs (lib/sync.ts).

export type CostKind = 'visit' | 'pharmacy' | 'device' | 'lab' | 'other';
export const COST_KINDS: CostKind[] = ['visit', 'pharmacy', 'device', 'lab', 'other'];

/** `secu` / `mut`: refund expected; `secuOk` / `mutOk`: it came in. */
export type Cost = { id: string; day: string; what: string; kind: CostKind; paid: number; secu?: number; mut?: number; secuOk?: boolean; mutOk?: boolean };

/** A synced record holds at most 64 KB: the newest this many, and none older than 3 years. */
export const MAX_COSTS = 300;
const KEEP_YEARS = 3;
/** A refund not in after this many days is worth checking. */
export const LATE_DAYS = 30;

const cents = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 100_000_000 ? v : undefined);

/** Euros as typed ("12,50", "12.5", "12 €") to cents, or null. */
export function parseEuros(s: string): number | null {
  const t = s.replace(/[\s€]/g, '').replace(',', '.');
  if (!/^\d{1,7}(\.\d{0,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** Cents back to how one types them: 1250 → "12,50" (fr) or "12.50". */
export const typedEuros = (c: number | undefined, fr: boolean) => (c === undefined ? '' : (c / 100).toFixed(2).replace('.', fr ? ',' : '.'));

/** Sorted newest first, cut to what one record can hold. */
export function cleanCosts(v: unknown, now = Date.now()): Cost[] | null {
  if (!Array.isArray(v)) return null;
  const oldest = `${new Date(now).getFullYear() - KEEP_YEARS}-01-01`;
  const out: Cost[] = [];
  for (const c of v as Partial<Cost>[]) {
    if (!c || typeof c.id !== 'string' || !c.id || c.id.length > 64 || typeof c.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(c.day) || c.day < oldest) continue;
    const paid = cents(c.paid);
    if (paid === undefined) continue;
    const secu = cents(c.secu);
    const mut = cents(c.mut);
    out.push({
      id: c.id,
      day: c.day,
      what: typeof c.what === 'string' ? c.what.slice(0, 80) : '',
      kind: COST_KINDS.includes(c.kind as CostKind) ? (c.kind as CostKind) : 'other',
      paid,
      ...(secu !== undefined ? { secu, ...(c.secuOk ? { secuOk: true } : {}) } : {}),
      ...(mut !== undefined ? { mut, ...(c.mutOk ? { mutOk: true } : {}) } : {}),
    });
  }
  return out.sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id)).slice(0, MAX_COSTS);
}

export type Totals = { paid: number; secu: number; mut: number; awaited: number; left: number; late: number };

/** A year's sums. `left`: paid minus every refund expected, received or not. `late`: costs with a refund awaited for over LATE_DAYS. */
export function totals(costs: Cost[], year: number, today: string): Totals {
  const t: Totals = { paid: 0, secu: 0, mut: 0, awaited: 0, left: 0, late: 0 };
  const lateBefore = new Date(Date.parse(`${today}T12:00:00Z`) - LATE_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const c of costs) {
    if (!c.day.startsWith(`${year}-`)) continue;
    t.paid += c.paid;
    if (c.secuOk) t.secu += c.secu ?? 0;
    if (c.mutOk) t.mut += c.mut ?? 0;
    const waiting = (c.secu && !c.secuOk ? c.secu : 0) + (c.mut && !c.mutOk ? c.mut : 0);
    t.awaited += waiting;
    if (waiting && c.day < lateBefore) t.late++;
  }
  t.left = Math.max(0, t.paid - t.secu - t.mut - t.awaited);
  return t;
}

/** Years that have costs, plus this one, newest first. */
export const yearsOf = (costs: Cost[], thisYear: number) => [...new Set([thisYear, ...costs.map((c) => Number(c.day.slice(0, 4)))])].sort((a, b) => b - a);

/** A spreadsheet of one year (semicolons and decimal commas in French, as Excel there expects). */
export function costsCsv(costs: Cost[], year: number, head: string[], kinds: Record<CostKind, string>, fr: boolean): string {
  const sep = fr ? ';' : ',';
  const cell = (s: string) => (s.includes(sep) || /["\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const rows = costs
    .filter((c) => c.day.startsWith(`${year}-`))
    .slice()
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((c) => [c.day, c.what, kinds[c.kind], typedEuros(c.paid, fr), typedEuros(c.secu, fr), c.secu ? (c.secuOk ? '1' : '0') : '', typedEuros(c.mut, fr), c.mut ? (c.mutOk ? '1' : '0') : ''].map(cell).join(sep));
  return [head.map(cell).join(sep), ...rows].join('\n');
}
