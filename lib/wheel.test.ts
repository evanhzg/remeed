import { describe, expect, it } from 'vitest';
import { isPlausible } from './diabetes';
import { lastLine, lineOf, nudge, textAt, wheelFor } from './wheel';

const o = { unit: 'mg/dL', step: 0.5, pump: false } as const;
const glucose = wheelFor('glucose', o);
const mmol = wheelFor('glucose', { ...o, unit: 'mmol/L' });
const carbs = wheelFor('carbs', o);
const pen = wheelFor('insulin', o);
const pump = wheelFor('insulin', { ...o, pump: true });

describe('the ruler', () => {
  it('says each line as it would be typed, and finds it again', () => {
    for (const w of [glucose, mmol, carbs, pen, pump, wheelFor('insulin', { ...o, step: 1 })]) {
      for (let i = 0; i <= lastLine(w); i++) if (textAt(w, i)) expect(lineOf(w, textAt(w, i))).toBe(i);
      expect(Number.isInteger(w.every)).toBe(true);
    }
    expect(textAt(glucose, 122)).toBe('142');
    expect(textAt(mmol, 40)).toBe('5.0');
    expect([textAt(pen, 9), textAt(pen, 10)]).toEqual(['4.5', '5']);
    expect(textAt(pump, 3)).toBe('0.3');
  });
  it('holds nothing that the entry would refuse, and nothing at zero', () => {
    expect([textAt(carbs, 0), textAt(pen, 0)]).toEqual(['', '']);
    expect([carbs.max, pen.max].map((v, i) => isPlausible(i ? 'insulin' : 'carbs', v))).toEqual([true, true]);
    expect([glucose.min, glucose.max].every((v) => isPlausible('glucose', v))).toBe(true);
  });
  it('starts from nothing for a dose', () => {
    expect([pen.start, pump.start, carbs.start]).toEqual([0, 0, 0]);
    expect(lineOf(pen, '')).toBe(0);
    expect(textAt(glucose, lineOf(glucose, ''))).toBe('120');
  });
  it('stands at the nearest line for what is typed, or at its end', () => {
    expect(lineOf(pen, '4,6')).toBe(9);
    expect(lineOf(glucose, '900')).toBe(lastLine(glucose));
    expect(lineOf(glucose, '5')).toBe(0);
  });
  it('goes one line up or down from what is there', () => {
    expect([nudge(pen, '4,55', 1), nudge(pen, '4,55', -1), nudge(pen, '4,5', 1), nudge(pen, '4,5', -1)]).toEqual(['5', '4.5', '5', '4']);
    expect([nudge(pen, '', 1), nudge(pen, '', -1), nudge(pen, '0,5', -1)]).toEqual(['0.5', '', '']);
    expect([nudge(glucose, '', 1), nudge(glucose, '', -1), nudge(glucose, '700', -1), nudge(glucose, '20', -1)]).toEqual(['120', '120', '699', '20']);
    expect([nudge(mmol, '5,6', 1), nudge(pump, '0,3', -1)]).toEqual(['5.7', '0.2']);
  });
});
