import { describe, expect, it } from 'vitest';
import { heldByOther, personalKeys } from './localData';

describe('personalKeys', () => {
  it('keeps the device choices and other apps, and takes everything else', () => {
    expect(personalKeys(['remeed-v1', 'remeed-theme', 'remeed-nav-prefs', 'remeed-calendar', 'remeed-sync', 'remeed-anything-new', 'hud-scene', 'sb-x-auth-token'])).toEqual(['remeed-v1', 'remeed-sync', 'remeed-anything-new']);
  });
});

describe('heldByOther', () => {
  it('only when another account synced here', () => {
    expect(heldByOther(JSON.stringify({ userId: 'a', known: {} }), 'b')).toBe(true);
    expect(heldByOther(JSON.stringify({ userId: 'a', known: {} }), 'a')).toBe(false);
    expect(heldByOther(null, 'b')).toBe(false);
    expect(heldByOther('broken', 'b')).toBe(false);
  });
});
