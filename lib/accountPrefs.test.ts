import { describe, expect, it } from 'vitest';
import { cleanAccountPrefs } from './accountPrefs';
import { cleanTabs } from './navPrefs';

describe('account prefs', () => {
  it('keeps what is valid and fills the rest', () => {
    expect(cleanAccountPrefs({ tabs: ['plan', 'nope', 'stock'], topics: ['goals', 'x'], stockSort: 'bad', theme: 'dark', capitalize: false, setupDone: true })).toEqual({
      tabs: cleanTabs(['plan', 'stock']),
      topics: ['goals'],
      stockList: false,
      stockSort: 'urgency',
      setupDone: true,
      theme: 'dark',
      capitalize: false,
    });
  });
  // D-20: nothing chosen follows the phone.
  it('falls back to the phone for a missing or unknown theme', () => {
    expect(cleanAccountPrefs({ tabs: [] })?.theme).toBe('auto');
    expect(cleanAccountPrefs({ tabs: [], theme: 'sepia' })?.theme).toBe('auto');
    expect(cleanAccountPrefs({ tabs: [], theme: 'light' })?.theme).toBe('light');
  });

  it('is no record without a bar', () => {
    expect(cleanAccountPrefs(null)).toBeNull();
    expect(cleanAccountPrefs({ theme: 'dark' })).toBeNull();
  });
});
