import { describe, expect, it } from 'vitest';
import { bodyAt, BUBBLE, dropPath, droplets, skinAt } from './drop';

const size = { w: 390, h: 844, at: 120 };
const angles = Array.from({ length: 72 }, (_, i) => (i / 72) * 2 * Math.PI);

describe('the drop', () => {
  it('starts as the bubble, where it is', () => {
    const b = bodyAt(0, size);
    expect(b.y).toBe(size.at);
    expect(b.x + b.r).toBeCloseTo(BUBBLE.w);
    for (const a of angles) expect(skinAt(a, 0, size)).toBeCloseTo(BUBBLE.h / 2);
    expect(droplets(0, size)).toEqual([]);
  });
  it('stays held to the place it came from until it covers it', () => {
    for (let t = 0; t <= 1; t += 0.02) {
      const b = bodyAt(t, size);
      const back = Math.hypot(b.x - 8, b.y - size.at);
      expect(skinAt(Math.atan2(size.at - b.y, 8 - b.x), t, size), `at ${t.toFixed(2)}`).toBeGreaterThan(back);
    }
  });
  it('ends over the whole screen, on any screen and wherever the bubble was', () => {
    for (const [w, h] of [[360, 640], [390, 844], [1200, 800]]) {
      for (const at of [80, 400, h - 60]) {
        const b = bodyAt(1, { w, h, at });
        const corner = Math.max(...[0, w].flatMap((x) => [0, h].map((y) => Math.hypot(x - b.x, y - b.y))));
        for (const a of angles) expect(skinAt(a, 1, { w, h, at })).toBeGreaterThan(corner + 10);
      }
    }
  });
  it('is always a shape that can be drawn', () => {
    for (let t = 0; t <= 1; t += 0.05) expect(dropPath(t, size)).toMatch(/^M[^N]+Z$/);
  });
});
