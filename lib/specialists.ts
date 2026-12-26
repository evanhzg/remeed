// The appointment form's shortcuts: the usual visits, then the specialists of the conditions chosen.
// Pure; kept out of reminders.ts, which the server functions copy.

/** The specialists a condition brings to the appointment form's shortcuts, after the usual ones. */
const SPECIALISTS = {
  allergist: { fr: 'Allergologue', en: 'Allergist' },
  neurologist: { fr: 'Neurologue', en: 'Neurologist' },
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
