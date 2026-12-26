// The sentences that carry a unit, in both languages.
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

async function texts(lang: 'fr' | 'en') {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'remeed-lang' ? lang : null), setItem: () => undefined, removeItem: () => undefined });
  return { tit: (await import('./i18n')).tit, tes: (await import('./estimateText')).tes };
}

describe('the dose sentence and the estimate', () => {
  it('in French', async () => {
    const { tit, tes } = await texts('fr');
    expect(tit.perDay(2, '1', 'comprimés', 3)).toBe('1 comprimé 2 fois par jour, tous les 3 jours');
    expect(tit.perDay(1, '1', '', 1)).toBe('dose de 1 par jour');
    expect(tit.perDay(2, '1', '', 3)).toBe('dose de 1, 2 fois par jour, tous les 3 jours');
    expect(tes.left(1, 'comprimés')).toBe('estimation\u00a0: ≈ 1 comprimé restant');
  });
  it('in English', async () => {
    const { tit, tes } = await texts('en');
    expect(tit.perDay(2, '1', 'tablets', 3)).toBe('1 tablet twice a day, every 3 days');
    expect(tit.perDay(1, '1', '', 3)).toBe('dose of 1 every 3 days');
    expect(tes.left(1, 'tablets')).toBe('estimate: ≈ 1 tablet left');
  });
});
