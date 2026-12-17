import { describe, expect, it } from 'vitest';
import { amountInc, kgInc, qtyInc, secInc, stepTo, targetInc } from './steps';

describe('steps', () => {
  it('lands on multiples', () => {
    expect(stepTo(4.5, 1, 0.5)).toBe(5);
    expect(stepTo(4.3, 1, 0.5)).toBe(4.5);
    expect(stepTo(4.3, -1, 0.5)).toBe(4);
    expect(stepTo(0.3, -1, 0.1)).toBe(0.2);
    expect(stepTo(0.2, 1, 0.1)).toBe(0.3);
    expect(stepTo(0, -1, 1)).toBe(0);
    expect(stepTo(9, 1, 1, 0, 9)).toBe(9);
  });
  it('uses the step of where it lands', () => {
    expect(stepTo(60, -1, secInc)).toBe(55);
    expect(stepTo(55, 1, secInc)).toBe(60);
    expect(stepTo(60, 1, secInc)).toBe(75);
    expect(stepTo(10, -1, kgInc)).toBe(9);
    expect(stepTo(10, 1, kgInc)).toBe(12.5);
    expect(stepTo(100, -1, targetInc)).toBe(95);
  });
  it('goes up and down through every value the same way', () => {
    for (const inc of [secInc, kgInc, targetInc, (v: number) => qtyInc(v, 'g')]) {
      const up = [0];
      while (up.length < 80) up.push(stepTo(up[up.length - 1], 1, inc));
      expect(new Set(up).size).toBe(80);
      const down = [up[79]];
      while (down[down.length - 1] > 0) down.push(stepTo(down[down.length - 1], -1, inc));
      expect(down.reverse()).toEqual(up);
    }
  });
  it('fits the unit and the size of the target', () => {
    expect(amountInc(10, 'km')).toBe(0.5);
    expect(amountInc(10, 'pages')).toBe(1);
    expect(amountInc(3, 'L')).toBe(0.1);
    expect(amountInc(600, '€')).toBe(10);
    expect(amountInc(10000, 'pas')).toBe(1000);
    expect(qtyInc(1)).toBe(1);
    expect(qtyInc(200, 'g')).toBe(50);
    expect(qtyInc(1, 'L')).toBe(0.5);
  });
});
