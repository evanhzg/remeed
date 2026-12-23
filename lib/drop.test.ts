import { describe, expect, it } from 'vitest';
import { BUBBLE, stretchAt, stretchPath } from './drop';

const size = { w: 390, h: 844, at: 120 };
const points = (path: string) => path.slice(1, -1).split('L').map((p) => p.split(' ').map(Number));

describe('the stretched bubble', () => {
  it('starts as the bubble, where it is', () => {
    expect(stretchAt(0, size)).toEqual({ tip: BUBBLE.w, end: 24, root: [24, 24], head: [24, 24] });
    const ys = points(stretchPath(0, size)).map(([, y]) => y);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([96, 144]);
  });
  it('holds to the edge at every moment, and only grows once let go', () => {
    let tip = 0;
    for (let t = 0.12; t <= 1; t += 0.02) {
      const s = stretchAt(t, size);
      expect(Math.min(...s.root)).toBeGreaterThanOrEqual(24);
      expect(s.tip).toBeGreaterThan(tip);
      expect(s.tip - s.end).toBeGreaterThan(0);
      tip = s.tip;
      const xs = points(stretchPath(t, size)).map(([x]) => x);
      expect(xs[0]).toBe(0);
      expect(xs.at(-1)).toBe(0);
    }
  });
  it('ends over the whole screen, on any screen and wherever the bubble was', () => {
    for (const [w, h] of [[360, 640], [390, 844], [1200, 800]]) {
      for (const at of [80, 400, h - 60]) {
        const s = stretchAt(1, { w, h, at });
        expect(s.tip - s.end).toBeGreaterThanOrEqual(w);
        for (const half of [s.root, s.head]) {
          expect(at - half[0]).toBeLessThan(-20);
          expect(at + half[1]).toBeGreaterThan(h + 20);
        }
      }
    }
  });
  it('is always a shape that can be drawn', () => {
    for (let t = 0; t <= 1; t += 0.05) expect(stretchPath(t, size)).toMatch(/^M[^N]+Z$/);
  });
});
