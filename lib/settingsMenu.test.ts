import { describe, expect, it } from 'vitest';
import { guestRow, MENU } from './settingsMenu';

describe('Réglages without an account', () => {
  it('offers no page about what a guest does not have', () => {
    const rows = MENU.flatMap((g) => g.rows).filter(guestRow);
    for (const k of ['today', 'nav', 'push', 'sensor', 'widget'] as const) expect(rows).not.toContain(k);
    for (const k of ['care', 'diabetes', 'meals', 'shortcuts', 'emergency', 'look', 'install', 'circle', 'data'] as const) expect(rows).toContain(k);
  });
});
