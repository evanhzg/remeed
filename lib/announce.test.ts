import { describe, expect, it, vi } from 'vitest';

const said = vi.fn();
const Platform = { OS: 'ios' };
vi.mock('react-native', () => ({ Platform, AccessibilityInfo: { announceForAccessibility: said } }));
const { announce } = await import('./announce');

describe('announce', () => {
  it('speaks on a phone, and leaves the web to its live region', () => {
    announce('a: −1. Undo');
    Platform.OS = 'web';
    announce('b');
    expect(said.mock.calls).toEqual([['a: −1. Undo']]);
  });
});
