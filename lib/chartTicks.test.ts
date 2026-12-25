import { describe, expect, it } from 'vitest';
import { clearTicks, type Tick } from './chartTicks';

const five = (x: number): Tick => ({ x, width: 30, anchor: 'middle' });
const now = (x: number): Tick => ({ x, width: 60, anchor: 'end' });

describe('time labels under a chart', () => {
  it('keeps them all when there is room', () => {
    expect(clearTicks([five(60), five(160), five(260), now(400)])).toHaveLength(4);
  });
  it('drops the one that would print over "Now" (B7-20: 260 px wide)', () => {
    const kept = clearTicks([five(56), five(100), five(144), now(190)]);
    expect(kept.map((t) => t.x)).toEqual([56, 100, 190]);
  });
  it('never lets two touch, however narrow', () => {
    for (let w = 40; w <= 400; w += 7) {
      const kept = clearTicks([five(w * 0.17), five(w * 0.42), five(w * 0.67), now(w)]);
      expect(kept[kept.length - 1].x).toBe(w);
      kept.slice(1).forEach((t, i) => {
        const before = kept[i];
        expect(before.x + 15).toBeLessThan(t.anchor === 'end' ? t.x - t.width : t.x - t.width / 2);
      });
    }
  });
});
