import { describe, expect, it } from 'vitest';
import { MGDL_PER_MMOL } from './diabetes';
import { parseQuickLog, type QuickLogOptions } from './quickLog';

const mg: QuickLogOptions = { unit: 'mg/dL' };
const mmol: QuickLogOptions = { unit: 'mmol/L' };
const run = (text: string, o = mg) => parseQuickLog(text, o);
const drafts = (text: string, o = mg) => {
  const r = run(text, o);
  if (r.status !== 'ok') throw new Error(`${text}: ${JSON.stringify(r)}`);
  return r.drafts;
};
const reason = (text: string, o = mg) => {
  const r = run(text, o);
  return r.status === 'ask' ? r.reason : r.status;
};
const carbs = (value: number) => ({ kind: 'carbs', value });
const rapid = (value: number) => ({ kind: 'insulin', value, insulin: 'rapid' });
const basal = (value: number) => ({ kind: 'insulin', value, insulin: 'basal' });

describe('parseQuickLog', () => {
  it.each([
    ['45 g glucides 4,5 u rapide', [carbs(45), rapid(4.5)]],
    ['carbs 30', [carbs(30)]],
    ['30 glucides', [carbs(30)]],
    ['45g', [carbs(45)]],
    ['15 g de glucose', [carbs(15)]],
    ['lente 18 u', [basal(18)]],
    ['lente 18', [basal(18)]],
    ['18u lantus', [basal(18)]],
    ['6u humalog', [rapid(6)]],
    ['4.5U Novorapid', [rapid(4.5)]],
    ['4 rapide', [rapid(4)]],
    ['  LENTE   18   U ', [basal(18)]],
    ['glycémie 142', [{ kind: 'glucose', value: 142 }]],
    ['blood sugar 120', [{ kind: 'glucose', value: 120 }]],
    ['4 u rapide 18 u lente', [rapid(4), basal(18)]],
    ['rapide 4 lente 18', [rapid(4), basal(18)]],
    ['rapide 4 u, glycémie 150, glucides 40', [{ kind: 'glucose', value: 150 }, carbs(40), rapid(4)]],
  ])('%s', (text, expected) => {
    expect(drafts(text)).toEqual(expected);
  });

  it('reads glucose in the person’s unit, or the one written', () => {
    expect(drafts('glycemie 7,8', mmol)[0].value).toBeCloseTo(7.8 * MGDL_PER_MMOL);
    expect(drafts('bg 7.8 mmol')[0].value).toBeCloseTo(7.8 * MGDL_PER_MMOL);
    expect(drafts('142 mg/dl', mmol)[0].value).toBe(142);
  });

  it('keeps the other words as the note', () => {
    expect(run('pâtes, 60 g')).toMatchObject({ status: 'ok', note: 'Pâtes' });
    expect(run('45 g')).toMatchObject({ status: 'ok', note: undefined });
  });

  it('knows the insulin names from Réglages', () => {
    expect(drafts('5 u abc+', { ...mg, rapidName: 'Abc+' })).toEqual([rapid(5)]);
  });

  it('asks the type of an untyped insulin, with the amount kept as written', () => {
    expect(run('pizza, 6 u')).toEqual({ status: 'ask', reason: 'insulin_type', drafts: [{ kind: 'insulin', value: 6 }], note: 'Pizza' });
    expect(reason('6 u')).toBe('insulin_type');
    expect(reason('insuline 6')).toBe('insulin_type');
  });

  it.each([
    ['142', 'bare_number'],
    ['glycémie 142 et 45', 'bare_number'],
    ['4 u lente 18', 'bare_number'],
    ['glycémie 7,8', 'glucose_unit'],
    ['glycémie 1,20 g/l', 'glucose_unit'],
    ['600 g glucides', 'implausible'],
    ['rapide 450 u', 'implausible'],
    ['lente 0 u', 'implausible'],
    ['rapide 4 u rapide 5 u', 'duplicate'],
    ['30 g carbs 20 g', 'duplicate'],
    ['4-6 u', 'range'],
    ['4 ou 6 u rapide', 'range'],
    ['1/2 u', 'range'],
    ['rapide -4 u', 'range'],
    ['lente 18 u à 22h', 'time'],
    ['hier 6 u rapide', 'time'],
  ])('asks about %s (%s)', (text, why) => {
    expect(reason(text)).toBe(why);
  });

  it('asks when the number fits the other unit', () => {
    expect(reason('glycémie 142', mmol)).toBe('glucose_unit');
    expect(reason('glycémie 45', mmol)).toBe('glucose_unit');
  });

  it.each([
    '',
    'bonjour',
    'on se voit à 14h',
    'rendez-vous au 12 rue des Lilas',
    'pas de rapide 4 u',
    'j’ai oublié la lente 18 u',
    'tu as fait 6 u ?',
    'c’est rapide 5 minutes',
    '3 ugly bananas',
    'il faut racheter de la farine et du sucre pour le gâteau de dimanche, 500 g',
  ])('leaves a message alone: %s', (text) => {
    expect(run(text)).toEqual({ status: 'none' });
  });
});
