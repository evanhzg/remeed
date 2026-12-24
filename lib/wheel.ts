// The numbers of an entry, on a ruler that scrolls (components/ValueWheel.tsx). What is typed is never rounded
// to the ruler: it only stands at the nearest line. Pure.

import { type Kind, parseNumber, type Unit } from './diabetes';

export type Wheel = {
  min: number;
  max: number;
  step: number;
  /** A number is written every so many lines. */
  every: number;
  /** Between two lines, in points. */
  gap: number;
  /** Where it stands while nothing is entered. Only a place to start from: never a value by itself. */
  start: number;
  /** Always this many after the comma. */
  digits?: number;
};

/** `step`: of the pen; a pump gives tenths. Insulin starts from nothing: the app never hints at a dose. */
export function wheelFor(kind: Kind, o: { unit: Unit; step: number; pump: boolean }): Wheel {
  if (kind === 'glucose') return o.unit === 'mmol/L' ? { min: 1, max: 33, step: 0.1, every: 5, gap: 12, start: 6.5, digits: 1 } : { min: 20, max: 600, step: 1, every: 10, gap: 9, start: 120 };
  if (kind === 'carbs') return { min: 0, max: 300, step: 1, every: 5, gap: 12, start: 0 };
  return o.pump ? { min: 0, max: 60, step: 0.1, every: 5, gap: 12, start: 0 } : { min: 0, max: 60, step: o.step, every: 1 / o.step, gap: o.step === 1 ? 34 : 24, start: 0 };
}

export const lastLine = (w: Wheel): number => Math.round((w.max - w.min) / w.step);
/** As it would be typed. Nothing, at zero. */
export function textOf(w: Wheel, value: number): string {
  if (value <= 0) return '';
  return w.digits === undefined ? String(+value.toFixed(2)) : value.toFixed(w.digits);
}
export const textAt = (w: Wheel, line: number): string => textOf(w, w.min + line * w.step);
/** The line this text stands at. */
export function lineOf(w: Wheel, text: string): number {
  const v = parseNumber(text) ?? w.start;
  return Math.max(0, Math.min(lastLine(w), Math.round((v - w.min) / w.step)));
}
/** One line further, up or down, from what is there: 4.55 goes to 5 or to 4.5. From nothing, to where the ruler stands. */
export function nudge(w: Wheel, text: string, way: 1 | -1): string {
  const v = parseNumber(text);
  if (v === undefined) return w.start > w.min ? textOf(w, w.start) : way > 0 ? textAt(w, 1) : '';
  const at = (v - w.min) / w.step;
  const next = way > 0 ? Math.floor(at + 1e-6) + 1 : Math.ceil(at - 1e-6) - 1;
  return textAt(w, Math.max(0, next));
}
