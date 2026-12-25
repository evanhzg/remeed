// The glucose report on paper: figures, time in ranges and the 24-hour curve on the first page,
// then one small chart a day. Everything is labelled, so it also reads in black and white.

import { MIN_SHARE_READINGS } from './diabetes';
import { tsafety } from './safetyText';
import type { ExplainId } from './explain';
import { type Agp, level, RANGES, REF, runs, wholePercents } from './agp';
import { tagp } from './agpText';
import { formatGlucose, type Range, type Unit } from './diabetes';
import { dateLocale, isFr, num } from './i18n';
import { A4, Pdf, type Point, wrap } from './pdf';

export type AgpPdfInput = { agp: Agp; unit: Unit; now: number; name?: string; treatments: string[] };

const INK = '#1a1d2e';
const MUTED = '#5a5f73';
const LINE = '#cfd2dc';
const TARGET = '#e6f4ea';
const MEDIAN = '#14532d';
const BAND = '#8dbfa0';
const WIDE = '#cfe3d6';
const COLORS: Record<Range, string> = { veryHigh: '#c2570c', high: '#f2b84b', in: '#3f9d63', low: '#e06666', veryLow: '#991b1b' };
const M = 42;
const RIGHT = A4.w - M;

export const pct = (n: number) => (isFr ? `${n} %` : `${n}%`);
/** A range's share: "moins de 1 %" rather than 0 when there was a little. */
export const share = (whole: number, raw: number) => (whole === 0 && raw > 0 ? `< ${pct(1)}` : pct(whole));
/** The limits of a range, as written on the report. */
export function limits(r: Range, unit: Unit): string {
  const g = (v: number) => num(formatGlucose(v, unit));
  const step = unit === 'mmol/L' ? 1.8 : 1;
  if (r === 'veryHigh') return `> ${g(REF.veryHigh)}`;
  if (r === 'high') return `${g(REF.high + step)} – ${g(REF.veryHigh)}`;
  if (r === 'in') return `${g(REF.low)} – ${g(REF.high)}`;
  if (r === 'low') return `${g(REF.veryLow)} – ${g(REF.low - step)}`;
  return `< ${g(REF.veryLow)}`;
}

export const longDay = (t: number) => new Date(t).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long', year: 'numeric' });
/** First and last day of the report. */
export const periodOf = (a: Agp, now: number) => tagp.period(longDay(Date.parse(`${a.profiles[0].day}T12:00:00`)), longDay(now));

/** A range's share, or its number of readings when there are too few for percentages. */
export const rangeValue = (a: Agp, whole: Record<Range, number>, r: Range) =>
  a.count < MIN_SHARE_READINGS ? String(Math.round((a.ranges[r] * a.count) / 100)) : share(whole[r], a.ranges[r]);

/** What the shares are shares of. */
export const basisOf = (a: Agp) => {
  const days = a.profiles.filter((p) => p.points.length).length;
  return a.count < MIN_SHARE_READINGS ? `${tsafety.basis(a.count, days)}. ${tsafety.sharesFrom(MIN_SHARE_READINGS)}` : tsafety.basis(a.count, days);
};

/** The figures, label and value, as shown on screen and on paper. */
/** Label, value, and what explains it on screen. */
export function figures(a: Agp, unit: Unit): [string, string, ExplainId][] {
  return [
    [tagp.avg, `${num(formatGlucose(a.avg, unit))} ${unit}`, 'avg'],
    [tagp.gmi, a.gmi === null ? tsafety.notEnough : pct(0).replace('0', num(a.gmi.toFixed(1))), 'gmi'],
    [tagp.cv, a.cv === null ? tsafety.notEnough : pct(Math.round(a.cv)), 'cv'],
    a.coverage === null ? [tagp.count, String(a.count), 'count'] : [tagp.coverage, pct(Math.round(a.coverage)), 'coverage'],
    ...(a.lows === null ? [] : ([[tagp.lows, String(a.lows), 'lows']] as [string, string, ExplainId][])),
  ];
}

export function agpPdf({ agp: a, unit, now, name, treatments }: AgpPdfInput): Uint8Array<ArrayBuffer> {
  const pdf = new Pdf(tagp.title);
  const g = (v: number) => num(formatGlucose(v, unit));
  const heading = (y: number, text: string) => pdf.text(M, y, text, { size: 13, bold: true });
  const para = (y: number, text: string, size = 8.5) => {
    for (const l of wrap(text, size, RIGHT - M)) {
      pdf.text(M, y, l, { size, color: MUTED });
      y += size * 1.35;
    }
    return y;
  };

  /* Page 1 */
  pdf.page();
  pdf.text(M, 58, tagp.title, { size: 22, bold: true });
  pdf.text(RIGHT, 58, 'remeed', { size: 12, bold: true, color: MUTED, align: 'right' });
  let y = 78;
  if (name) {
    pdf.text(M, y, name, { size: 12 });
    y += 16;
  }
  pdf.text(M, y, periodOf(a, now), { size: 10.5, color: MUTED });
  y += 14;
  if (a.partial) y = para(y, a.source === 'manual' ? tagp.manual : tagp.partial);
  y += 16;

  const top = y;
  heading(y, tagp.figures);
  y += 20;
  for (const [label, value] of figures(a, unit)) {
    pdf.text(M, y, label, { size: 10, color: MUTED });
    pdf.text(275, y, value, { size: 11, bold: true, align: 'right' });
    pdf.line([[M, y + 6], [275, y + 6]], LINE, 0.5);
    y += 21;
  }

  const col = 315;
  pdf.text(col, top, a.source === 'sensor' ? tagp.tir : tagp.shares, { size: 13, bold: true });
  const whole = wholePercents(a.ranges);
  pdf.text(col, top + 128, basisOf(a), { size: 8, color: MUTED });
  const barTop = top + 10;
  const barH = 105;
  let by = barTop;
  RANGES.forEach((r, i) => {
    const h = (a.ranges[r] / 100) * barH;
    pdf.box(col, by, 26, h, COLORS[r]);
    by += h;
    const ly = barTop + 12 + i * 21;
    pdf.box(col + 40, ly - 7, 8, 8, COLORS[r]);
    pdf.text(col + 54, ly, tagp.ranges[r], { size: 10, bold: r === 'in' });
    pdf.text(col + 128, ly, limits(r, unit), { size: 8.5, color: MUTED });
    pdf.text(RIGHT, ly, rangeValue(a, whole, r), { size: 11, bold: true, align: 'right' });
  });
  y = Math.max(y, top + 128) + 14;
  if (a.gmi === null) y = para(y, tsafety.gmiNeeds) + 2;
  y = para(y, tagp.usual) + 18;

  heading(y, `${tagp.curve} (${unit})`);
  y += 14;
  const stretches = runs(a.curve);
  if (!stretches.length) y = para(y, tagp.noCurve) + 18;
  else {
    y = para(y, tagp.curveHint) + 6;
    const box = { x: M + 26, y, w: RIGHT - M - 26, h: 210 };
    const px = (m: number) => box.x + (m / 1440) * box.w;
    const py = (v: number) => box.y + (1 - level(v)) * box.h;
    pdf.box(box.x, py(REF.high), box.w, py(REF.low) - py(REF.high), TARGET);
    for (const run of stretches) {
      const band = (hi: 'p95' | 'p75', lo: 'p5' | 'p25', color: string) =>
        pdf.fill([...run.map((b): Point => [px(b.m), py(b[hi])]), ...[...run].reverse().map((b): Point => [px(b.m), py(b[lo])])], color);
      band('p95', 'p5', WIDE);
      band('p75', 'p25', BAND);
    }
    for (const v of Object.values(REF)) {
      const main = v === REF.low || v === REF.high;
      pdf.line([[box.x, py(v)], [box.x + box.w, py(v)]], main ? MEDIAN : LINE, main ? 0.8 : 0.5);
      pdf.text(box.x - 5, py(v) + 3, g(v), { size: 8, color: MUTED, align: 'right', bold: main });
    }
    for (const run of stretches) pdf.line(run.map((b): Point => [px(b.m), py(b.p50)]), MEDIAN, 2);
    pdf.line([[box.x, box.y + box.h], [box.x + box.w, box.y + box.h]], INK, 0.8);
    for (let h = 0; h <= 24; h += 3) {
      pdf.line([[px(h * 60), box.y + box.h], [px(h * 60), box.y + box.h + 3]], INK, 0.8);
      pdf.text(px(h * 60), box.y + box.h + 13, isFr ? `${h} h` : `${h}:00`, { size: 8, color: MUTED, align: 'center' });
    }
    y += box.h + 36;
  }

  if (treatments.length) {
    // A long list goes on as many pages as it needs; it is never cut without saying so.
    if (y > A4.h - 100) {
      pdf.page();
      y = 58;
    }
    heading(y, tagp.treatments);
    y += 16;
    for (const line of treatments.flatMap((x) => wrap(`• ${x}`, 9.5, RIGHT - M))) {
      if (y > A4.h - 60) {
        pdf.page();
        y = 58;
      }
      pdf.text(M, y, line, { size: 9.5 });
      y += 13.5;
    }
  }

  /* Day by day: a week a row */
  pdf.page();
  heading(58, `${tagp.daily} (${unit})`);
  const cols = 7;
  const gap = 6;
  const left = M + 20;
  const w = (RIGHT - left - gap * (cols - 1)) / cols;
  const h = 92;
  // Monday first, so the same weekday is always in the same column.
  const offset = (new Date(`${a.profiles[0].day}T12:00:00`).getDay() + 6) % 7;
  a.profiles.forEach((p, i) => {
    const at = i + offset;
    const x = left + (at % cols) * (w + gap);
    const yy = 92 + Math.floor(at / cols) * (h + 34);
    const date = new Date(`${p.day}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'short', day: 'numeric', month: 'numeric' });
    const py = (v: number) => yy + (1 - level(v)) * h;
    pdf.text(x, yy - 5, date, { size: 8, bold: true });
    pdf.box(x, yy, w, h, '#f6f7f9');
    pdf.box(x, py(REF.high), w, py(REF.low) - py(REF.high), TARGET);
    for (const v of [REF.low, REF.high]) {
      pdf.line([[x, py(v)], [x + w, py(v)]], BAND, 0.5);
      if (at % cols === 0 || i === 0) pdf.text(x - 3, py(v) + 2.5, g(v), { size: 7, color: MUTED, align: 'right' });
    }
    if (a.source === 'manual') for (const q of p.points) pdf.box(x + (q.m / 1440) * w - 1.2, py(q.v) - 1.2, 2.4, 2.4, INK);
    else {
      let run: Point[] = [];
      let prev = -99;
      for (const q of p.points) {
        if (q.m - prev > 20) {
          pdf.line(run, INK, 0.9);
          run = [];
        }
        run.push([x + (q.m / 1440) * w, py(q.v)]);
        prev = q.m;
      }
      pdf.line(run, INK, 0.9);
    }
  });

  pdf.eachPage((n, of) => {
    pdf.text(M, A4.h - 28, tagp.foot(longDay(now)), { size: 7.5, color: MUTED });
    pdf.text(RIGHT, A4.h - 28, tagp.page(n, of), { size: 7.5, color: MUTED, align: 'right' });
  });
  return pdf.bytes();
}
