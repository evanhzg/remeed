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
  it('is no record without a bar', () => {
    expect(cleanAccountPrefs(null)).toBeNull();
    expect(cleanAccountPrefs({ theme: 'dark' })).toBeNull();
  });
});
