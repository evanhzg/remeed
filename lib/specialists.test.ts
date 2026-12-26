import { describe, expect, it } from 'vitest';
import { PRESETS } from './reminders';
import { apptKinds } from './specialists';

const USUAL = ['Psychiatrist', 'Endocrinologist', 'GP'];

describe('appointment shortcuts', () => {
  it('adds the specialists of the conditions chosen after the usual ones', () => {
    expect(apptKinds(USUAL, ['parkinson'], false)).toEqual([...USUAL, 'Neurologist', 'Physiotherapist', 'Speech therapist']);
    expect(apptKinds(USUAL, ['allergy'], true)).toEqual([...USUAL, 'Allergologue']);
    expect(apptKinds(USUAL, ['adhd'], true)).toEqual([...USUAL, 'Pédopsychiatre', 'Pédiatre']);
  });
  it('names each one once, whichever conditions bring it', () => {
    expect(apptKinds(USUAL, ['parkinson', 'alzheimer'], false)).toEqual([...USUAL, 'Neurologist', 'Physiotherapist', 'Speech therapist']);
    expect(apptKinds(['Neurologue'], ['alzheimer'], true)).toEqual(['Neurologue', 'Orthophoniste']);
  });
  it('takes the shortcut away with the condition, and knows nothing of the others', () => {
    expect(apptKinds(USUAL, [], false)).toEqual(USUAL);
    expect(apptKinds(USUAL, null, false)).toEqual(USUAL);
    expect(apptKinds(USUAL, ['depression', 'constructor', 'toString'], false)).toEqual(USUAL);
  });
  it('words a specialist as Plan words its yearly visit, so booking one hides the suggestion', () => {
    const title = (p: string) => PRESETS.find((x) => x.preset === p)!.title;
    expect(apptKinds([], ['parkinson'], true)[0]).toBe(title('neurologist').fr);
    expect(apptKinds([], ['allergy'], false)).toEqual([title('allergist').en]);
  });
});
