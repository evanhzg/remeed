import { describe, expect, it } from 'vitest';
import { BUBBLE } from './drop';
import { edgeAt, edgeOf, pageShape, REACH, reachIn, spring, stepAside } from './flow';

const mids = [100, 154, 208];

describe('the edge around the bubbles', () => {
  it('clears each bubble, at every height of it', () => {
    const r = BUBBLE.h / 2;
    for (const m of mids) for (let d = -r; d <= r; d++) expect(edgeAt(m + d, mids)).toBeGreaterThan(BUBBLE.w - r + Math.sqrt(r * r - d * d));
  });
  it('is flat away from them', () => {
    const e = edgeOf(mids);
    expect(e.x[0]).toBe(0);
    expect(e.x.at(-1)).toBe(0);
    expect(reachIn(e, 300, 400)).toBe(0);
    expect(reachIn(e, 0, 400)).toBeCloseTo(REACH, 0);
    expect(edgeOf([]).x).toEqual([]);
    expect(pageShape(e)).not.toContain('NaN');
  });
});

describe('stepping aside', () => {
  const ends = (b: { left: number; right: number; limit: number }, push: number) => {
    const { shift, scale } = stepAside(b, push);
    return [b.right - (b.right - b.left) * scale + shift, b.right + shift].map(Math.round);
  };
  it('slides where there is room, else is squeezed, and never passes its limit', () => {
    expect(ends({ left: 16, right: 90, limit: 374 }, 30)).toEqual([46, 120]);
    expect(ends({ left: 33, right: 357, limit: 362 }, 13)).toEqual([46, 362]);
    expect(stepAside({ left: 33, right: 357, limit: 357 }, 0)).toEqual({ shift: 0, scale: 1 });
  });
  it('comes to rest in its place, a little past it on the way', () => {
    let [at, v, most] = [0, 0, 0];
    for (let i = 0; i < 90; i++) {
      [at, v] = spring(at, v, 10, 1 / 60);
      most = Math.max(most, at);
    }
    expect(at).toBeCloseTo(10, 1);
    expect(most).toBeGreaterThan(10.2);
    expect(most).toBeLessThan(13);
  });
});
