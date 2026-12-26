// Values, averages and the summary for the doctor, in words. Pure: dates come in, text comes out.
import { band, type Care, type Check, defOf, keysOf, knownConditions, lastDays, maxScore, resultsOf, score, summary, type Track } from './care';
import { measureName, tca } from './careText';
import { colon, dateLocale, num, tName, unitFor } from './i18n';
import type { Item } from './predict';

const round = (n: number, d = 1) => String(Number(n.toFixed(d)));
const unitOf = (id: string, custom: Care['custom']) => defOf(id, custom)?.unit;

/** One number of a measure, with what it is out of or its unit: "6 / 10", "7,5 h". */
export function formatNumber(id: string, v: number, custom: Care['custom']): string {
  const def = defOf(id, custom);
  if (def && (def.kind === 'faces' || def.kind === 'level')) return `${num(round(v))} / ${def.max}`;
  const unit = unitOf(id, custom);
  return unit ? `${num(round(v))} ${unit}` : num(round(v));
}

/** What a check-in says of a measure, or '' when it says nothing. */
export function formatValue(id: string, values: Record<string, number>, custom: Care['custom']): string {
  if (id === 'bp') return values.sys !== undefined && values.dia !== undefined ? `${values.sys}/${values.dia} mmHg` : '';
  const v = values[id];
  if (v === undefined) return '';
  return id === 'mood' ? (tca.moods[v - 1] ?? '') : formatNumber(id, v, custom);
}

/** Every measure a check-in holds, in the person's order, then the ones they stopped following. */
export function idsIn(check: Check, care: Care | null): string[] {
  const keys = new Set(Object.keys(check.values));
  const followed = (care?.measures ?? []).filter((id) => keysOf(id).some((k) => keys.has(k)));
  const seen = new Set(followed.flatMap(keysOf));
  return [...followed, ...new Set([...keys].filter((k) => !seen.has(k)).map((k) => (k === 'sys' || k === 'dia' ? 'bp' : k)))];
}

/** The average of a measure over the last `n` days: "3,4 / 5", "128/82 mmHg"; null without any value. */
export function averageOf(id: string, checks: Check[], n: number, now: number, custom: Care['custom']): { text: string; change: string | null; days: number; range: string } | null {
  const key = keysOf(id)[0];
  const s = summary(checks, key, n, now);
  if (!s) return null;
  const d = s.change === null ? null : Number(s.change.toFixed(id === 'bp' ? 0 : 1));
  const change = d === null ? null : Math.abs(d) < 0.1 ? tca.steady : tca.change(`${d > 0 ? '+' : '−'}${num(round(Math.abs(d)))}`, n);
  if (id === 'bp') {
    const dia = summary(checks, 'dia', n, now);
    return { text: `${Math.round(s.avg)}/${dia ? Math.round(dia.avg) : '–'} mmHg`, change: change && `${tca.sysOnly} ${change}`, days: s.days, range: `${tca.sysOnly} ${tca.minmax(String(Math.round(s.min)), String(Math.round(s.max)))}` };
  }
  return { text: formatNumber(id, s.avg, custom), change, days: s.days, range: tca.minmax(num(round(s.min)), num(round(s.max))) };
}

export const longDay = (at: string | number) => new Date(at).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long', year: 'numeric' });
/** "mar. 12 janv." */
export const dayLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'short', day: 'numeric', month: 'short' });

export type ReportInput = { care: Care; tracks: Track[]; days: number; now: number; treatments: string[]; /** Lines about glucose, when there are. */ glucose?: string[]; notes?: boolean; /** "Pour Mamie": someone looked after, not the main person. */ who?: string };

/** Plain text, for a message, a mail or a print: what was noted, nothing concluded. The support plan is never in it. */
export function report({ care, tracks, days, now, treatments, glucose, notes, who }: ReportInput): string {
  const checks = tracks.filter((t): t is Check => t.kind === 'check');
  const range = lastDays(days, now);
  const from = new Date(`${range[0]}T00:00:00`).getTime();
  const out: string[] = [tca.report, ...(who ? [who] : []), tca.from(longDay(from), longDay(now)), ''];
  const block = (title: string, lines: string[]) => {
    if (lines.length) out.push(title, ...lines.map((l) => `• ${l}`), '');
  };
  if (knownConditions(care.conditions).length) out.push(knownConditions(care.conditions).map((id) => (id === 'other' && care.other) || tca.conditions[id]).join(', '), '');
  if (glucose?.length) block(tca.glucose, glucose);
  block(
    tca.average,
    care.measures.flatMap((id) => {
      const a = averageOf(id, checks, days, now, care.custom);
      return a ? [`${measureName(id, care.custom)}${colon} ${a.text} (${a.range}, ${tca.noted(a.days)})${a.change ? ` ; ${a.change}` : ''}`] : [];
    }),
  );
  block(
    tca.tests,
    (['phq9', 'gad7'] as const).flatMap((kind) =>
      resultsOf(tracks, kind)
        .filter((r) => Date.parse(r.at) >= from)
        .map((r) => `${longDay(r.at)}${colon} ${tca.testName[kind]} ${score(r.answers)} / ${maxScore(kind)}, ${tca.bands[kind][band(kind, score(r.answers))].toLowerCase()}`),
    ),
  );
  block(tca.treatments, treatments);
  if (notes) block(tca.history, checks.filter((x) => x.note && Date.parse(x.at) >= from).map((x) => `${longDay(x.at)}${colon} ${x.note}`));
  out.push(tca.reportFoot);
  return out.join('\n');
}

/** A treatment as noted in the stock: "Doliprane : 1 comprimé · 08:00". */
export function treatmentLine(i: Item): string {
  const d = i.details;
  const dose = d?.dose ? `${num(d.dose)} ${unitFor(d.dose, d.doseUnit ?? '')}`.trim() : '';
  return [tName(i.name), [dose, d?.times?.join(', ')].filter(Boolean).join(' · ')].filter(Boolean).join(`${colon} `);
}
