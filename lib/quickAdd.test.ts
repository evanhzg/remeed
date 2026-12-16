import { describe, expect, it } from 'vitest';
import { logPreset, QUICK_ADD } from './quickAdd';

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
    expect(QUICK_ADD.slice(0, 3).every((a) => a.group === 'health')).toBe(true);
  });
  it('sends every health action to /log with a preset the log understands', () => {
    for (const a of QUICK_ADD.filter((x) => x.group === 'health')) {
      const q = Object.fromEntries(new URLSearchParams(a.href.split('?')[1]));
      expect(a.href.startsWith('/log?')).toBe(true);
      expect(logPreset(q).focus).toBe(q.focus);
    }
  });
});
