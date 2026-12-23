import { describe, expect, it } from 'vitest';
import { paletteOf, PALETTES } from '../constants/theme';
import { accentFamily, allowedHue, contrast, HUES, hueTaken, oklab, rgb } from './accent';
import { DEFAULT_SETTINGS, type Entry } from './diabetes';
import { COLORS, lookOf, paintOf, parseSaved, rangeTintOn, type Saved, SEASONS, seasonChoice, seasonOn, accentHue } from './look';
import { planPush } from './syncCore';
import { TINT_ALPHA, TINT_FRESH_MS, tintZone } from './rangeTint';

const MODES = ['light', 'dark'] as const;
const BASES = [...COLORS, ...SEASONS];
const ALL_HUES = Array.from({ length: 360 }, (_, h) => h);

/** Everything read as text or seen as a control, as constants/theme.test.ts asks of the built-in looks. */
function unreadable(key: string, mode: (typeof MODES)[number]): string[] {
  const p = paletteOf(key, mode);
  const bad: string[] = [];
  const need = (what: string, fg: string, bg: string, min: number) => {
    const c = contrast(fg, bg);
    if (c < min) bad.push(`${key} ${mode} ${what} ${fg} on ${bg}: ${c.toFixed(2)}`);
  };
  for (const on of ['bg', 'surface'] as const) {
    for (const k of ['ink', 'ink2', 'muted', 'accentText', 'danger', 'warn', 'success', 'warm'] as const) need(`${k}/${on}`, p[k], p[on], 4.5);
    need(`control/${on}`, p.accent, p[on], 3);
  }
  need('control/bgMuted', p.accent, p.bgMuted, 3);
  for (const m of p.metal) for (const on of ['bg', 'surface', 'accentSoft'] as const) need(`metal/${on}`, m, p[on], on === 'accentSoft' ? 4 : 4.5);
  need('accentText/accentSoft', p.accentText, p.accentSoft, 4.5);
  need('ink/accentSoft', p.ink, p.accentSoft, 4.5);
  need('ink/bgMuted', p.ink, p.bgMuted, 4.5);
  for (const k of ['accent', 'accentHover', 'accentPress'] as const) need(`onAccent/${k}`, p.onAccent, p[k], 4.5);
  for (const [k, v] of Object.entries(p.goal)) need(`goal ${k}`, v, p.surface, 4.5);
  return bad;
}

const apart = (a: string, b: string) => Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]));

describe.each(MODES)('the custom accent, %s', (mode) => {
  it.each(BASES)('is readable over %s at every hue of the circle', (base) => {
    expect(ALL_HUES.flatMap((h) => unreadable(`${base}:${h}`, mode))).toEqual([]);
  });

  it('never looks like danger, warning, success or a glucose zone', () => {
    const own = PALETTES.encre[mode];
    const close: string[] = [];
    for (const h of ALL_HUES) {
      const p = paletteOf(`encre:${h}`, mode);
      for (const k of ['danger', 'warn', 'success'] as const) {
        const d = Math.min(apart(p.accent, own[k]), apart(p.accentText, own[k]));
        if (d < 0.07) close.push(`${h} ${k} ${d.toFixed(3)}`);
      }
    }
    expect(close).toEqual([]);
  });

  it('changes nothing that means something', () => {
    const own = PALETTES.encre[mode];
    for (const key of ['encre:300', ...SEASONS]) {
      const p = paletteOf(key, mode);
      for (const k of ['danger', 'dangerSoft', 'warn', 'warnSoft', 'success', 'successSoft', 'warm', 'home', 'goal'] as const) expect(p[k]).toEqual(own[k]);
    }
  });
});

it('moves a hue that means something to the nearest one that does not', () => {
  expect([20, 40, 90, 150, 190].map(allowedHue)).toEqual([2, 2, 102, 118, 204]);
  expect(allowedHue(-75)).toBe(285);
  expect(ALL_HUES.every((h) => !hueTaken(allowedHue(h)))).toBe(true);
  expect(HUES.filter(hueTaken)).toEqual([]);
  expect(accentFamily(25, 'light', PALETTES.encre.light)).toEqual(accentFamily(2, 'light', PALETTES.encre.light));
});

describe.each(SEASONS)('the season %s', (season) => {
  it.each(MODES)('is readable, %s', (mode) => expect(unreadable(season, mode)).toEqual([]));
});

it('follows the calendar, northern hemisphere', () => {
  const on = (m: number, d: number) => seasonOn(new Date(2026, m - 1, d, 12));
  expect([on(1, 1), on(3, 19), on(3, 20), on(6, 20), on(6, 21), on(9, 22), on(9, 23), on(12, 20), on(12, 21)]).toEqual(['hiver', 'hiver', 'printemps', 'printemps', 'ete', 'ete', 'automne', 'automne', 'hiver']);
});

describe('what is saved', () => {
  const NOW = new Date(2026, 6, 14, 12).getTime();
  const look = { colors: 'prune', titles: 'ronds', corners: 'doux', ground: 'points' } as const;
  const saved = (extra: unknown, plan = true): Saved => parseSaved(JSON.stringify({ look, extra, plan: { active: plan, until: null } }));

  it('draws a season, "au fil des saisons" and an accent with the plan', () => {
    expect(paintOf(saved(null), NOW)).toBe('prune');
    expect(paintOf(saved({ season: 'hiver' }), NOW)).toBe('hiver');
    expect(paintOf(saved({ season: 'auto', accent: 260 }), NOW)).toBe('ete:260');
    expect(paintOf(saved({ accent: 20 }), NOW)).toBe('prune:2');
  });

  it('draws the usual look without the plan, even with colours opened by meeds', () => {
    const s = saved({ season: 'hiver', accent: 260 }, false);
    expect(paintOf(s, NOW)).toBe('encre');
    expect(paintOf({ ...s, unlocked: [{ colors: 'prune', until: new Date(NOW + 1000).toISOString() }] }, NOW)).toBe('prune');
    // Tried on the design page, it is drawn.
    expect(paintOf(s, NOW, { look: lookOf(s, NOW), extra: { season: 'auto' } })).toBe('ete');
  });

  it('keeps what a newer version wrote, and ignores what it cannot read', () => {
    const extra = { season: 'mousson', accent: 'bleu', rangeTint: 'yes', sparkles: true };
    const s = saved(extra);
    expect(s.extra).toEqual(extra);
    expect([seasonChoice(s.extra), accentHue(s.extra), rangeTintOn(s.extra)]).toEqual([null, null, false]);
    expect(paintOf(s, NOW)).toBe('prune');
  });

  it('is left alone online by a version that doesn’t know the record', () => {
    // An older app holds no `settings/look-extra`: a setting missing here is never deleted.
    expect(planPush({}, { 'settings/look-extra': 'h' }, new Date(NOW).toISOString()).rows).toEqual([]);
  });

  it('never breaks on anything saved', () => {
    for (const bad of ['', 'x', '[]', '{"extra":[1]}', '{"extra":"hiver"}', '{"extra":7}', 'null']) expect(paintOf(parseSaved(bad), NOW)).toBe('encre');
    expect(paletteOf('nothing:abc', 'light')).toEqual(PALETTES.encre.light);
  });
});

describe('the tint that follows the range', () => {
  const NOW = Date.parse('2026-07-14T12:00:00Z');
  const at = (ago: number, value: number): Entry => ({ id: `g${ago}`, at: new Date(NOW - ago).toISOString(), kind: 'glucose', value });
  const zone = (e: Entry[]) => tintZone(e, DEFAULT_SETTINGS, NOW)?.range ?? null;

  it('is the zone of the last reading, only while it is under 15 minutes old', () => {
    expect(zone([at(60_000, 120)])).toBe('in');
    expect(zone([at(60_000, 60)])).toBe('low');
    expect(zone([at(TINT_FRESH_MS - 1, 250)])).toBe('high');
    expect(zone([at(TINT_FRESH_MS, 120)])).toBeNull();
    expect(zone([])).toBeNull();
    expect(zone([at(-3 * 60_000, 120)])).toBeNull();
    // The newest one decides, not an older one in range.
    expect(zone([at(10 * 60_000, 120), at(60_000, 60)])).toBe('low');
  });

  it.each(MODES)('leaves every text as readable as AA asks, %s', (mode) => {
    const over = (top: string, alpha: number, under: string) => `#${rgb(top).map((v, i) => Math.round(v * alpha + rgb(under)[i] * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`;
    const bad: string[] = [];
    for (const base of BASES) {
      const p = paletteOf(base, mode);
      for (const zoneColor of [p.success, p.warn, p.danger]) {
        const bg = over(zoneColor, TINT_ALPHA[mode].top, p.bg);
        for (const k of ['ink', 'ink2', 'muted', 'accentText'] as const) if (contrast(p[k], bg) < 4.5) bad.push(`${base} ${k} on ${zoneColor}: ${contrast(p[k], bg).toFixed(2)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
