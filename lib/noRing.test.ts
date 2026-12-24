import { describe, expect, it } from 'vitest';
import { noRingWays } from './noRing';

describe('the ways out of a reminder that will not ring', () => {
  it('offers to sign in on the web, and words a saved reminder as saved', () => {
    expect(noRingWays({ native: false })).toEqual({ why: 'guestWhy', signIn: true });
    expect(noRingWays({ native: false, saved: true }).why).toBe('guestSavedWhy');
    expect(noRingWays({ native: false, saved: true, many: true }).why).toBe('guestManyWhy');
    expect(noRingWays({ native: false, step: true }).why).toBe('guestStep');
  });

  it('never sends the installed app to sign in for notifications it lacks', () => {
    expect(noRingWays({ native: true })).toEqual({ why: 'guestNative', signIn: false });
    expect(noRingWays({ native: true, many: true }).why).toBe('guestNativeMany');
    expect(noRingWays({ native: true, step: true }).why).toBe('guestNativeStep');
  });
});
