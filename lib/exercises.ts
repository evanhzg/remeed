// The exercises offered when building a routine, and ready-made routines.
// Plain data; the words are here too, in both languages, so the list stays in one place.

import type { Exercise } from './workout';

export const GROUPS = ['warmup', 'legs', 'push', 'pull', 'core', 'cardio', 'stretch'] as const;
export type Group = (typeof GROUPS)[number];

export type Known = { id: string; group: Group; fr: string; en: string; ex: Exercise };

const reps = (sets: number, n: number, rest = 60, more: Partial<Exercise> = {}): Exercise => ({ measure: 'reps', sets, reps: n, rest, ...more });
const time = (sets: number, sec: number, rest = 30, more: Partial<Exercise> = {}): Exercise => ({ measure: 'time', sets, sec, rest, ...more });
const dist = (km: number): Exercise => ({ measure: 'distance', sets: 1, km, rest: 0 });
const each = { sides: true };

export const EXERCISES: Known[] = [
  { id: 'march', group: 'warmup', fr: 'Marche sur place', en: 'March in place', ex: time(1, 120, 0) },
  { id: 'jacks', group: 'warmup', fr: 'Jumping jacks', en: 'Jumping jacks', ex: time(2, 30, 15) },
  { id: 'arm-circles', group: 'warmup', fr: 'Cercles de bras', en: 'Arm circles', ex: time(1, 30, 0) },
  { id: 'hip-circles', group: 'warmup', fr: 'Cercles de hanches', en: 'Hip circles', ex: time(1, 30, 0) },
  { id: 'cat-cow', group: 'warmup', fr: 'Chat-vache', en: 'Cat-cow', ex: reps(1, 10, 0) },
  { id: 'rope', group: 'warmup', fr: 'Corde à sauter', en: 'Jump rope', ex: time(3, 60, 30) },

  { id: 'squat', group: 'legs', fr: 'Squats', en: 'Squats', ex: reps(3, 12) },
  { id: 'back-squat', group: 'legs', fr: 'Squat à la barre', en: 'Barbell squat', ex: reps(4, 8, 120, { kg: 20 }) },
  { id: 'lunge', group: 'legs', fr: 'Fentes', en: 'Lunges', ex: reps(3, 10, 60, each) },
  { id: 'bridge', group: 'legs', fr: 'Pont fessier', en: 'Glute bridge', ex: reps(3, 12, 45) },
  { id: 'deadlift', group: 'legs', fr: 'Soulevé de terre', en: 'Deadlift', ex: reps(4, 6, 120, { kg: 20 }) },
  { id: 'leg-press', group: 'legs', fr: 'Presse à cuisses', en: 'Leg press', ex: reps(3, 10, 90, { kg: 40 }) },
  { id: 'leg-curl', group: 'legs', fr: 'Leg curl', en: 'Leg curl', ex: reps(3, 12, 60, { kg: 20 }) },
  { id: 'calf', group: 'legs', fr: 'Extensions mollets', en: 'Calf raises', ex: reps(3, 15, 45) },
  { id: 'wall-sit', group: 'legs', fr: 'Chaise contre le mur', en: 'Wall sit', ex: time(3, 30, 45) },

  { id: 'pushup', group: 'push', fr: 'Pompes', en: 'Push-ups', ex: reps(3, 10) },
  { id: 'knee-pushup', group: 'push', fr: 'Pompes sur les genoux', en: 'Knee push-ups', ex: reps(3, 10) },
  { id: 'bench', group: 'push', fr: 'Développé couché', en: 'Bench press', ex: reps(4, 8, 120, { kg: 20 }) },
  { id: 'db-press', group: 'push', fr: 'Développé haltères', en: 'Dumbbell press', ex: reps(3, 10, 90, { kg: 8 }) },
  { id: 'overhead', group: 'push', fr: 'Développé épaules', en: 'Shoulder press', ex: reps(3, 10, 90, { kg: 6 }) },
  { id: 'lateral', group: 'push', fr: 'Élévations latérales', en: 'Lateral raises', ex: reps(3, 12, 60, { kg: 4 }) },
  { id: 'dips', group: 'push', fr: 'Dips', en: 'Dips', ex: reps(3, 8, 90) },
  { id: 'triceps', group: 'push', fr: 'Extensions triceps', en: 'Triceps extensions', ex: reps(3, 12, 60, { kg: 5 }) },

  { id: 'pullup', group: 'pull', fr: 'Tractions', en: 'Pull-ups', ex: reps(3, 6, 120) },
  { id: 'row', group: 'pull', fr: 'Rowing haltère', en: 'Dumbbell row', ex: reps(3, 10, 60, { kg: 8, sides: true }) },
  { id: 'lat-pull', group: 'pull', fr: 'Tirage vertical', en: 'Lat pulldown', ex: reps(3, 10, 90, { kg: 25 }) },
  { id: 'cable-row', group: 'pull', fr: 'Tirage horizontal', en: 'Seated row', ex: reps(3, 10, 90, { kg: 25 }) },
  { id: 'curl', group: 'pull', fr: 'Curl biceps', en: 'Biceps curl', ex: reps(3, 12, 60, { kg: 6 }) },
  { id: 'superman', group: 'pull', fr: 'Superman', en: 'Superman', ex: reps(3, 12, 45) },

  { id: 'plank', group: 'core', fr: 'Gainage', en: 'Plank', ex: time(3, 30, 30) },
  { id: 'side-plank', group: 'core', fr: 'Gainage latéral', en: 'Side plank', ex: time(2, 20, 30, each) },
  { id: 'crunch', group: 'core', fr: 'Crunchs', en: 'Crunches', ex: reps(3, 15, 45) },
  { id: 'climber', group: 'core', fr: 'Mountain climbers', en: 'Mountain climbers', ex: time(3, 30, 30) },
  { id: 'dead-bug', group: 'core', fr: 'Dead bug', en: 'Dead bug', ex: reps(3, 8, 45, each) },
  { id: 'leg-raise', group: 'core', fr: 'Relevés de jambes', en: 'Leg raises', ex: reps(3, 10, 45) },

  { id: 'walk', group: 'cardio', fr: 'Marche rapide', en: 'Brisk walk', ex: dist(3) },
  { id: 'run', group: 'cardio', fr: 'Course à pied', en: 'Running', ex: dist(5) },
  { id: 'bike', group: 'cardio', fr: 'Vélo', en: 'Cycling', ex: dist(10) },
  { id: 'swim', group: 'cardio', fr: 'Natation', en: 'Swimming', ex: time(1, 1800, 0) },
  { id: 'elliptical', group: 'cardio', fr: 'Vélo elliptique', en: 'Elliptical', ex: time(1, 1200, 0) },
  { id: 'rower', group: 'cardio', fr: 'Rameur', en: 'Rowing machine', ex: time(1, 600, 60) },
  { id: 'burpee', group: 'cardio', fr: 'Burpees', en: 'Burpees', ex: reps(3, 8, 60) },
  { id: 'knees', group: 'cardio', fr: 'Montées de genoux', en: 'High knees', ex: time(4, 30, 30) },

  { id: 'hamstring', group: 'stretch', fr: 'Étirement ischio-jambiers', en: 'Hamstring stretch', ex: time(1, 30, 0, each) },
  { id: 'quad', group: 'stretch', fr: 'Étirement quadriceps', en: 'Quad stretch', ex: time(1, 30, 0, each) },
  { id: 'hip-flexor', group: 'stretch', fr: 'Étirement des hanches', en: 'Hip flexor stretch', ex: time(1, 30, 0, each) },
  { id: 'chest', group: 'stretch', fr: 'Étirement pectoraux', en: 'Chest stretch', ex: time(1, 30, 0) },
  { id: 'child', group: 'stretch', fr: "Posture de l’enfant", en: "Child's pose", ex: time(1, 45, 0) },
  { id: 'neck', group: 'stretch', fr: 'Étirement de la nuque', en: 'Neck stretch', ex: time(1, 20, 0, each) },
];

type Part = { fr: string; en: string; rounds?: number; ids: [string, Partial<Exercise>?][] };
export type Template = { id: string; fr: string; en: string; parts: Part[] };

const WARM: Part = { fr: 'Échauffement', en: 'Warm-up', ids: [['march'], ['arm-circles'], ['hip-circles']] };
const COOL = (ids: string[]): Part => ({ fr: 'Étirements', en: 'Stretching', ids: ids.map((id) => [id]) });

export const TEMPLATES: Template[] = [
  {
    id: 'full', fr: 'Corps entier, sans matériel', en: 'Full body, no equipment',
    parts: [
      WARM,
      { fr: 'Circuit', en: 'Circuit', rounds: 3, ids: [['squat', { sets: 1, rest: 30 }], ['pushup', { sets: 1, rest: 30 }], ['lunge', { sets: 1, rest: 30 }], ['plank', { sets: 1, rest: 60 }]] },
      COOL(['hamstring', 'child']),
    ],
  },
  {
    id: 'upper', fr: 'Haut du corps', en: 'Upper body',
    parts: [WARM, { fr: 'Force', en: 'Strength', ids: [['db-press'], ['row'], ['overhead'], ['curl'], ['triceps']] }, COOL(['chest', 'neck'])],
  },
  {
    id: 'lower', fr: 'Bas du corps', en: 'Lower body',
    parts: [WARM, { fr: 'Force', en: 'Strength', ids: [['squat'], ['lunge'], ['bridge'], ['calf'], ['wall-sit']] }, COOL(['hamstring', 'quad', 'hip-flexor'])],
  },
  {
    id: 'cardio', fr: 'Cardio doux', en: 'Easy cardio',
    parts: [WARM, { fr: 'Cardio', en: 'Cardio', ids: [['walk']] }, COOL(['hamstring', 'quad'])],
  },
  {
    id: 'mobility', fr: 'Mobilité et étirements', en: 'Mobility and stretching',
    parts: [{ fr: 'Mobilité', en: 'Mobility', ids: [['cat-cow'], ['hip-circles'], ['arm-circles']] }, COOL(['hamstring', 'hip-flexor', 'quad', 'chest', 'child', 'neck'])],
  },
];

export const knownById = (id: string) => EXERCISES.find((e) => e.id === id);

/** A template spelled out: its blocks, and its exercises in order. */
export function fromTemplate(t: Template, fr: boolean): { chapters: { name: string; order: number; rounds?: number }[]; items: { text: string; chapter: string; ex: Exercise }[] } {
  const name = (x: { fr: string; en: string }) => (fr ? x.fr : x.en);
  return {
    chapters: t.parts.map((p, order) => ({ name: name(p), order, ...(p.rounds ? { rounds: p.rounds } : {}) })),
    items: t.parts.flatMap((p) =>
      p.ids.map(([id, more]) => {
        const k = knownById(id)!;
        return { text: name(k), chapter: name(p), ex: { ...k.ex, ...more } };
      }),
    ),
  };
}
