import { describe, expect, it } from 'vitest';
import { storeScope } from './circle';
import type { Check, TestResult } from './care';
import { averageOf, formatValue, idsIn, report } from './careFormat';
import { forms, LINES, tca } from './careText';
import { planPushes } from './pushPlan';
import { CHECK_IN, PRESETS, presetsFor } from './reminders';

const NOW = new Date('2026-12-17T18:00:00').getTime();
const check = (day: string, values: Record<string, number>, note?: string): Check => ({ id: day, kind: 'check', at: new Date(`${day}T09:00:00`).toISOString(), values, note });
const care = { conditions: ['hypertension' as const], measures: ['bp', 'mood'], custom: [{ id: 'c_1', name: 'Coffee', kind: 'number' as const, unit: 'cups' }] };

it('words every question and band the scores need', () => {
  expect(forms.phq9.items).toHaveLength(9);
  expect(forms.gad7.items).toHaveLength(7);
  expect(tca.bands.phq9).toHaveLength(5);
  expect(tca.bands.gad7).toHaveLength(4);
  expect(tca.moods).toHaveLength(5);
  expect(LINES.some((l) => l.urgent)).toBe(true);
});

describe('values in words', () => {
  it('reads a check-in', () => {
    const c = check('2026-12-17', { sys: 128, dia: 82, mood: 4, c_1: 3, old: 1 });
    expect(idsIn(c, care)).toEqual(['bp', 'mood', 'c_1', 'old']);
    expect(formatValue('bp', c.values, care.custom)).toBe('128/82 mmHg');
    expect(formatValue('mood', c.values, care.custom)).toBe(tca.moods[3]);
    expect(formatValue('c_1', c.values, care.custom)).toBe('3 cups');
    expect(formatValue('pulse', c.values, care.custom)).toBe('');
  });
  it('averages', () => {
    expect(averageOf('bp', [check('2026-12-17', { sys: 120, dia: 80 }), check('2026-12-16', { sys: 130, dia: 84 })], 7, NOW, [])).toMatchObject({ text: '125/82 mmHg', days: 2, change: null });
    expect(averageOf('mood', [], 7, NOW, [])).toBeNull();
  });
});

describe('the summary for the doctor', () => {
  const tests: TestResult[] = [{ id: 't', kind: 'phq9', at: new Date('2026-12-10T10:00:00').toISOString(), answers: [1, 1, 1, 1, 1, 1, 1, 0, 0] }];
  const tracks = [check('2026-12-17', { mood: 2 }, 'A long day'), check('2026-10-01', { mood: 5 }, 'Too old'), ...tests];
  const input = { care: { ...care, plan: { signs: 'secret sign', people: [{ name: 'Sam' }] } }, tracks, days: 30, now: NOW, treatments: ['Metoprolol'] };
  it('holds the averages, the questionnaires and the treatments, and only the notes when asked', () => {
    const text = report(input);
    expect(text).toContain('7 / 27');
    expect(text).toContain('2 / 5');
    expect(text).toContain('Metoprolol');
    expect(text).not.toContain('A long day');
    const withNotes = report({ ...input, notes: true });
    // Someone looked after: their name under the title.
    expect(report({ ...input, who: 'For Mamie' }).split('\n')[1]).toBe('For Mamie');
    expect(text.split('\n')[1]).not.toBe('For Mamie');
    expect(withNotes).toContain('A long day');
    expect(withNotes).not.toContain('Too old');
  });
  it('never carries the support plan', () => {
    expect(report({ ...input, notes: true })).not.toMatch(/secret sign|Sam/);
  });
});

describe('what is suggested and shared', () => {
  const keys = (...a: Parameters<typeof presetsFor>) => presetsFor(...a).map((p) => p.preset);
  it('suggests follow-ups for what the person has', () => {
    expect(keys(null, { diabetes: false, checks: false })).toEqual(['gp', 'dentist']);
    expect(keys(['depression'], { diabetes: false, checks: true })).toEqual([CHECK_IN, 'gp', 'psychiatrist', 'psychologist', 'dentist']);
    expect(keys(['diabetes'], { diabetes: true, checks: false })).toContain('hba1c');
    expect(keys(['diabetes'], { diabetes: true, checks: false })).not.toContain('psychiatrist');
  });
  it('offers the specialists of the newer conditions, each visit once', () => {
    const none = { diabetes: false, checks: false };
    expect(keys(['parkinson'], none)).toEqual(['gp', 'neurologist', 'dentist']);
    expect(keys(['parkinson', 'alzheimer', 'migraine'], none).filter((k) => k === 'neurologist')).toHaveLength(1);
    expect(keys(['allergy'], none)).toContain('allergist');
    // Adults live with ADHD too: the psychiatrist, not a child psychiatrist (PR14c may suggest one for a child looked after).
    expect(keys(['adhd'], none)).toEqual(['gp', 'psychiatrist', 'dentist']);
    // None of them is diabetes: no glucose or insulin suggestion comes with them.
    expect(keys(['allergy', 'adhd', 'parkinson', 'alzheimer'], none).filter((k) => ['basal', 'check-morning', 'check-bedtime', 'endo', 'hba1c', 'eyes', 'feet'].includes(k))).toEqual([]);
    expect(keys([], none)).not.toContain('neurologist');
  });
  it('rings the check-in for its owner only, with nothing said of what is followed', () => {
    const { title, only: _only, ...p } = PRESETS.find((x) => x.preset === CHECK_IN)!;
    const r = { ...p, id: 'r', title: title.fr, enabled: true };
    const at = Date.parse('2026-12-17T19:45:00Z');
    const [push] = planPushes({ now: at, tz: 'Europe/Paris', lang: 'fr', reminders: [r], entries: [], items: [] });
    expect(push).toEqual({ key: 'r:2026-12-17', title: 'Faire le point', body: '20:30', url: '/check' });
    expect(planPushes({ now: at, tz: 'Europe/Paris', lang: 'fr', reminders: [{ ...r, lastDone: new Date(at).toISOString() }], entries: [], items: [] })).toEqual([]);
  });
  it('is never shared with the circle', () => {
    expect(storeScope('track', 'x')).toBeNull();
    expect(storeScope('settings', 'care')).toBeNull();
  });
});
