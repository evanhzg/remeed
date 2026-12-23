import { describe, expect, it } from 'vitest';
import { BUBBLE, dropPath, droplets, frontAt } from './drop';

const [w, h, at] = [390, 844, 120];
const heights = Array.from({ length: 85 }, (_, i) => i * 10);

describe('the drop', () => {
  it('starts as the bubble, at its height', () => {
    expect(frontAt(at, 0, w, h, at)).toBeCloseTo(BUBBLE.w);
    expect(frontAt(at + 200, 0, w, h, at)).toBeLessThan(1);
    expect(droplets(0, w, h, at)).toEqual([]);
  });
  it('ends over the whole screen, wherever the bubble was', () => {
    for (const from of [80, 400, 800]) for (const y of heights) expect(frontAt(y, 1, w, h, from)).toBeGreaterThan(w);
  });
  it('is always a shape that can be drawn', () => {
    for (let t = 0; t <= 1; t += 0.05) expect(dropPath(t, w, h, at)).toMatch(/^M0 [^N]+Z$/);
  });
});
