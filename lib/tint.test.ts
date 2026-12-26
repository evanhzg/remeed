import { describe, expect, it } from 'vitest';
import { paletteOf } from '../constants/theme';
import { contrast } from './accent';
import { ACCENTS } from './goals';
import { AISLES } from './lists';
import { COLORS, SEASONS } from './look';
import { AISLE_ACCENT, blend, catAccent, stageOf, tintOf } from './tint';

describe('coloured cards', () => {
  it('blends from one colour to the other', () => {
    expect([0, 0.5, 1].map((p) => blend('#000000', '#ffffff', p))).toEqual(['#000000', '#808080', '#ffffff']);
  });
  it('stay readable in every look, light and dark', () => {
    const bad: string[] = [];
    for (const look of [...COLORS, ...SEASONS]) {
      for (const mode of ['light', 'dark'] as const) {
        const p = paletteOf(look, mode);
        for (const a of ACCENTS) {
          const t = tintOf(p, a);
          const need = (what: string, fg: string, bg: string, min: number) => contrast(fg, bg) < min && bad.push(`${look} ${mode} ${a} ${what} ${contrast(fg, bg).toFixed(2)}`);
          need('ink/soft', p.ink, t.soft, 4.5);
          need('ink/fill', p.ink, t.fill, 4.5);
          need('ink2/soft', p.ink2, t.soft, 4.5);
          need('ink2/fill', p.ink2, t.fill, 4.5);
          need('muted/soft', p.muted, t.soft, 4.5);
          need('icon/soft', t.fg, t.soft, 3);
          need('icon/fill', t.fg, t.fill, 3);
          need('late/soft', p.warn, t.soft, 4.5);
        }
        if (contrast(p.warn, p.warnSoft) < 4.5) bad.push(`${look} ${mode} late`);
        for (const k of ['ink', 'ink2', 'muted'] as const) for (const on of ['successSoft', 'warnSoft'] as const) if (contrast(p[k], p[on]) < 4.5) bad.push(`${look} ${mode} ${k}/${on}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it('never gives two neighbours the same colour', () => {
    const cats = Array.from({ length: 9 }, (_, i) => ({ name: `c${i}` }));
    const colors = cats.map((x) => catAccent(cats, x.name));
    expect(colors.every((x, i) => !!x && x !== colors[i + 1])).toBe(true);
    expect(catAccent(cats, undefined)).toBeUndefined();
    const aisles = AISLES.map((a) => AISLE_ACCENT[a]);
    aisles.slice(1).forEach((a, i) => expect(a).not.toBe(aisles[i]));
  });
  it('tells what is not begun, under way and done', () => {
    expect([0, 0.01, 0.99, 1].map(stageOf)).toEqual(['todo', 'doing', 'doing', 'done']);
  });
});
