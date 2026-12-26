// The appointment form's shortcuts: the usual visits, then the specialists of the conditions chosen.
// Pure; kept out of reminders.ts, which the server functions copy.

import { PRESETS } from './reminders';

/** A yearly visit's title, as Plan suggests it: one wording, so a visit booked from a shortcut hides its suggestion. */
const presetTitle = (preset: string) => PRESETS.find((p) => p.preset === preset)!.title;

/** The specialists a condition brings to the appointment form's shortcuts, after the usual ones. */
const SPECIALISTS = {
  allergist: presetTitle('allergist'),
  neurologist: presetTitle('neurologist'),
  physio: { fr: 'Kinésithérapeute', en: 'Physiotherapist' },
  speech: { fr: 'Orthophoniste', en: 'Speech therapist' },
  paediatrician: { fr: 'Pédiatre', en: 'Paediatrician' },
  childPsychiatrist: { fr: 'Pédopsychiatre', en: 'Child psychiatrist' },
} as const;
const SPECIALISTS_OF: Record<string, readonly (keyof typeof SPECIALISTS)[]> = {
  allergy: ['allergist'],
  adhd: ['childPsychiatrist', 'paediatrician'],
  parkinson: ['neurologist', 'physio', 'speech'],
  alzheimer: ['neurologist', 'speech'],
};

/** The appointment shortcuts: the usual ones, then those of the conditions chosen, each once. */
export function apptKinds(usual: readonly string[], conditions: readonly string[] | null | undefined, fr: boolean): string[] {
  const extra = (conditions ?? []).flatMap((c) => (Object.hasOwn(SPECIALISTS_OF, c) ? SPECIALISTS_OF[c] : [])).map((k) => (fr ? SPECIALISTS[k].fr : SPECIALISTS[k].en));
  const seen = new Set<string>();
  return [...usual, ...extra].filter((k) => !seen.has(k.toLowerCase()) && !!seen.add(k.toLowerCase()));
}

/** A pet's visits: the vet first. No Doctolib there. */
const PET_KINDS = [
  { fr: 'Vétérinaire', en: 'Vet' },
  { fr: 'Vaccination', en: 'Vaccination' },
  { fr: 'Toilettage', en: 'Grooming' },
] as const;
export const petKinds = (fr: boolean): string[] => PET_KINDS.map((k) => (fr ? k.fr : k.en));
