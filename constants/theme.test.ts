import { describe, expect, it } from 'vitest';
import { COLORS } from '../lib/look';
import { font, PALETTES, radius } from './theme';

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

describe.each(COLORS)('the look %s', (name) => {
  it.each(['light', 'dark'] as const)('is readable, %s', (mode) => {
    const p = PALETTES[name][mode];
    const bad: string[] = [];
    const need = (what: string, fg: string, bg: string, min = 4.5) => {
      const c = contrast(fg, bg);
      if (c < min) bad.push(`${what} ${fg} on ${bg}: ${c.toFixed(2)}`);
    };
    for (const on of ['bg', 'surface'] as const) for (const k of ['ink', 'ink2', 'muted', 'accentText', 'danger', 'warn', 'success', 'warm'] as const) need(`${k}/${on}`, p[k], p[on]);
    for (const m of p.metal) for (const on of ['bg', 'surface', 'accentSoft'] as const) need(`metal/${on}`, m, p[on], on === 'accentSoft' ? 4 : 4.5);
    need('accentText/accentSoft', p.accentText, p.accentSoft);
    need('ink/bgMuted', p.ink, p.bgMuted);
    for (const k of ['accent', 'accentHover', 'accentPress'] as const) need(`onAccent/${k}`, p.onAccent, p[k]);
    for (const [k, v] of Object.entries(p.goal)) need(`goal ${k}`, v, p.surface);
    expect(bad).toEqual([]);
  });

  it.each(['light', 'dark'] as const)('keeps the colours that mean something, %s', (mode) => {
    const p = PALETTES[name][mode];
    const own = PALETTES.encre[mode];
    for (const k of ['danger', 'warn', 'success', 'warm', 'home', 'goal'] as const) expect(p[k]).toEqual(own[k]);
  });
});

it('draws as before without the plan', () => {
  expect(font.display).toBe('Outfit_700Bold');
  expect(radius.lg).toBe(20);
});
