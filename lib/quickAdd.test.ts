import { describe, expect, it } from 'vitest';
import { logPreset, QUICK_ADD, quickAdds } from './quickAdd';

describe('logPreset', () => {
  it('reads a new reading as glucose first', () => {
    expect(logPreset({})).toEqual({ insulin: undefined, focus: 'glucose' });
  });
  it('keeps the basal deep link of notifications and widgets', () => {
    expect(logPreset({ insulin: 'basal' })).toEqual({ insulin: 'basal', focus: 'insulin' });
  });
  it('focuses what quick add asked for', () => {
    expect(logPreset({ focus: 'carbs' }).focus).toBe('carbs');
    expect(logPreset({ focus: 'insulin' })).toEqual({ insulin: undefined, focus: 'insulin' });
    expect(logPreset({ focus: ['glucose', 'carbs'] }).focus).toBe('glucose');
  });
  it('ignores unknown values', () => {
    expect(logPreset({ insulin: 'mixed', focus: 'sleep' })).toEqual({ insulin: undefined, focus: 'glucose' });
  });
});

describe('QUICK_ADD', () => {
  it('offers each action once, health first', () => {
    expect(new Set(QUICK_ADD.map((a) => a.key)).size).toBe(QUICK_ADD.length);
    expect(QUICK_ADD.slice(0, 4).every((a) => a.group === 'health')).toBe(true);
  });
  it('shows at most seven at once, everything of health among them', () => {
    const first = QUICK_ADD.filter((a) => !a.rare);
    expect(first.length).toBeLessThanOrEqual(7);
    expect(QUICK_ADD.filter((a) => a.rare && a.group === 'health')).toEqual([]);
  });
  it('offers only what the person follows', () => {
    const health = (has: Parameters<typeof quickAdds>[0]) => quickAdds(has).filter((a) => a.group === 'health').map((a) => a.key);
    expect(health({ diabetes: true, checks: false })).toEqual(['glucose', 'insulin', 'meal']);
    expect(health({ diabetes: false, checks: true })).toEqual(['check']);
    expect(health({ diabetes: false, checks: false })).toEqual([]);
    expect(quickAdds({ diabetes: false, checks: false }).length).toBe(QUICK_ADD.length - 4);
  });
  it('sends every diabetes action to /log with a preset the log understands', () => {
    for (const a of QUICK_ADD.filter((x) => x.group === 'health' && x.key !== 'check')) {
      const q = Object.fromEntries(new URLSearchParams(a.href.split('?')[1]));
      expect(a.href.startsWith('/log?')).toBe(true);
      expect(logPreset(q).focus).toBe(q.focus);
    }
  });
});
