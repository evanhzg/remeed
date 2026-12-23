import { describe, expect, it } from 'vitest';
import { paletteOf } from '../constants/theme';
import { contrast, hueTaken, oklab, rgb } from './accent';
import { COLORS, parseSaved, SEASONS, wornOf } from './look';
import { cleanOpened, HALO_ALPHA, haloHexes, mergeOpened, openPiece, PIECE_COST, PIECES, pieceOf, spentOn } from './pieces';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const one = (id: string, at = '2026-12-20T00:00:00.000Z', cost = 60) => ({ id, at, cost });

describe('opening', () => {
  it('takes enough meeds, once, for good', () => {
    expect(openPiece([], 'motif', 'carnet', PIECE_COST.motif - 1, NOW)).toBeNull();
    const got = openPiece([], 'motif', 'carnet', PIECE_COST.motif, NOW)!;
    expect(spentOn(got)).toBe(PIECE_COST.motif);
    expect(openPiece(got, 'motif', 'carnet', 1000, NOW)).toBeNull();
    // A piece is only ever of its own kind.
    expect(openPiece([], 'mark', 'carnet', 1000, NOW)).toBeNull();
  });
  it('is paid for once when two devices opened the same', () => {
    const a = [one('trefle', '2026-12-20T00:00:00.000Z', 30)];
    const b = [one('trefle', '2026-12-21T00:00:00.000Z', 30), one('aurore', '2026-12-22T00:00:00.000Z', 90)];
    expect(spentOn(mergeOpened(a, b))).toBe(120);
    expect(mergeOpened(b, a)).toEqual(mergeOpened(a, b));
    expect(mergeOpened(a, b)[0].at).toBe(a[0].at);
  });
  it('reads anything saved, and keeps what a later version named', () => {
    expect(cleanOpened(null)).toEqual([]);
    expect(cleanOpened([null, { id: 'x' }, one('trefle', 'no'), one('later'), { ...one('carnet'), cost: -1 }])).toEqual([one('later')]);
  });
  it('gives every piece a name of its own', () => {
    const all = Object.values(PIECES).flat();
    expect(new Set(all).size).toBe(all.length);
  });
});

it('draws a piece with the plan only, and keeps the choice after', () => {
  const saved = (active: boolean) => parseSaved(JSON.stringify({ look: null, extra: { motif: 'carnet', halo: 'nonsense' }, plan: { active, until: null } }));
  expect(wornOf('motif', saved(true), NOW)).toBe('carnet');
  expect(wornOf('halo', saved(true), NOW)).toBeNull();
  expect(wornOf('motif', saved(false), NOW)).toBeNull();
  expect(saved(false).extra?.motif).toBe('carnet');
  expect(wornOf('motif', saved(false), NOW, { extra: { motif: 'ecailles' } })).toBe('ecailles');
  expect(pieceOf('motif', 'aurore')).toBeNull();
});

describe.each(['light', 'dark'] as const)('halos, %s', (mode) => {
  const over = (bg: string, hex: string, a: number) => `#${rgb(bg).map((v, i) => Math.round(v * (1 - a) + rgb(hex)[i] * a).toString(16).padStart(2, '0')).join('')}`;
  it('leaves the text as readable, at their strongest, over every look', () => {
    const bad: string[] = [];
    for (const key of [...COLORS, ...SEASONS]) {
      const p = paletteOf(key, mode);
      for (const id of PIECES.halo) {
        haloHexes(id, mode).forEach((hex, i) => {
          const bg = over(p.bg, hex, HALO_ALPHA[mode][i]);
          for (const k of ['ink', 'ink2', 'muted', 'danger', 'warn', 'success'] as const) {
            const r = contrast(p[k], bg);
            if (r < 4.5) bad.push(`${key} ${id} ${i} ${k} ${r.toFixed(2)}`);
          }
        });
      }
    }
    expect(bad).toEqual([]);
  });
  it('never has the hue of an alert or a glucose zone', () => {
    for (const id of PIECES.halo) for (const hex of haloHexes(id, mode)) {
      const [, a, b] = oklab(hex);
      expect(hueTaken(Math.round((Math.atan2(b, a) * 180) / Math.PI))).toBe(false);
    }
  });
});
