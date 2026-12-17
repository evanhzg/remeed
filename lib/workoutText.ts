// Workouts in words: what an exercise asks for, what was done, when.

import { dateLocale, num, two } from './i18n';
import { formatClock } from './timers';
import type { Exercise, SetDone } from './workout';

const kgText = (kg: number | undefined) => (kg ? `${num(kg)} kg` : '');
const join = (parts: (string | undefined | false)[]) => parts.filter(Boolean).join(' · ');

/** One set: "10", "0:30", "5 km". */
const core = (x: SetDone) => (x.km !== undefined ? `${num(x.km)} km` : x.sec !== undefined ? formatClock(x.sec) : String(x.reps ?? 0));

/** "3 × 10 · 20 kg · par côté", "3 × 0:30", "5 km". */
export function exerciseText(x: Exercise): string {
  const one = core(x.measure === 'reps' ? { reps: x.reps } : x.measure === 'time' ? { sec: x.sec } : { km: x.km });
  return join([x.sets > 1 ? `${x.sets} × ${one}` : x.measure === 'reps' ? `1 × ${one}` : one, kgText(x.measure === 'distance' ? undefined : x.kg), x.sides && two.perSide]);
}

/** What was done: "3 × 10 · 20 kg" when the sets are alike, "10 · 8 · 6 × 20 kg" otherwise. */
export function setsText(sets: SetDone[]): string {
  const same = sets.every((s) => core(s) === core(sets[0]) && s.kg === sets[0].kg);
  if (same) return join([sets.length > 1 ? `${sets.length} × ${core(sets[0])}` : core(sets[0]), kgText(sets[0].kg)]);
  return sets.map((s) => (s.kg ? `${core(s)} × ${kgText(s.kg)}` : core(s))).join(', ');
}

/** "lun. 14 déc.". */
export const dayText = (at: number) => new Date(at).toLocaleDateString(dateLocale, { weekday: 'short', day: 'numeric', month: 'short' });

/** "35 min", "1 h 05". */
export function spanText(sec: number): string {
  const m = Math.max(1, Math.round(sec / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
