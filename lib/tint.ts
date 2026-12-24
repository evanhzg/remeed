// The six quiet colours of the goals, as backgrounds: a list by its kind, an aisle or a category of a list,
// a goal and how far it is. Always next to a word or an icon that says the same. Pure.
import { rgb } from './accent';
import type { MeasureId, Tone } from './care';
import { type Accent, ACCENTS } from './goals';
import type { Aisle, ListKind } from './lists';
import type { ReminderKind } from './reminders';

/** `soft`: a card. `fill`: the part of it that is done. `line`: its edge. `fg`: an icon on it. Opaque, so words stay readable over any ground. */
export type Tint = { soft: string; fill: string; line: string; fg: string };
type Colors = { surface: string; bgMuted: string; line: string; ink2: string; goal: Record<Accent, string> };

const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');
/** `part` of `over` laid on `base`. */
export const blend = (base: string, over: string, part: number): string => {
  const [a, b] = [rgb(base), rgb(over)];
  return `#${a.map((v, i) => hex(v + (b[i] - v) * part)).join('')}`;
};

/** As strong as the words on them allow, in every look (tint.test.ts). */
const [SOFT, FILL] = [0.13, 0.25];

/** Without an accent: a plain card. */
export function tintOf(c: Colors, accent?: Accent): Tint {
  if (!accent) return { soft: c.surface, fill: c.bgMuted, line: c.line, fg: c.ink2 };
  const fg = c.goal[accent] ?? c.goal.blue;
  return { soft: blend(c.surface, fg, SOFT), fill: blend(c.surface, fg, FILL), line: blend(c.surface, fg, 0.4), fg };
}

export const KIND_ACCENT: Record<ListKind, Accent> = { groceries: 'sage', pharmacy: 'clay', todo: 'blue', custom: 'plum', workout: 'ochre' };

/** What nothing is known about keeps a plain card. */
export const AISLE_ACCENT: Record<Aisle, Accent | undefined> = { produce: 'sage', fresh: 'teal', pantry: 'ochre', drinks: 'blue', hygiene: 'plum', pharmacy: 'clay', other: undefined };
export const AISLE_ICONS = { produce: 'leaf-outline', fresh: 'snow-outline', pantry: 'basket-outline', drinks: 'wine-outline', hygiene: 'sparkles-outline', pharmacy: 'medkit-outline', other: 'ellipsis-horizontal' } as const satisfies Record<Aisle, string>;

/** A category's colour goes by its place in the list: two that follow each other never share one. */
export const catAccent = (cats: { name: string }[], name: string | undefined): Accent | undefined => {
  const at = cats.findIndex((c) => c.name === name);
  return at < 0 ? undefined : ACCENTS[(at + 1) % ACCENTS.length];
};

export const REMINDER_ACCENT: Record<ReminderKind, Accent> = { basal: 'blue', check: 'teal', change: 'ochre', appointment: 'clay', custom: 'plum' };

/** How a measure of the day reads; one that isn't judged is blue. The calm colours, never an alarm. */
export const TONE_ACCENT: Record<Tone, Accent> = { good: 'sage', middle: 'ochre', hard: 'clay' };
export const MEASURE_ICONS = {
  mood: 'happy-outline', energy: 'flash-outline', sleep: 'moon-outline', rest: 'bed-outline', anxiety: 'leaf-outline', pain: 'bandage-outline', headache: 'thunderstorm-outline', breath: 'cloud-outline',
  belly: 'nutrition-outline', bp: 'speedometer-outline', pulse: 'pulse-outline', weight: 'scale-outline', temperature: 'thermometer-outline', spo2: 'water-outline', peakflow: 'fitness-outline', seizures: 'alert-circle-outline',
} as const satisfies Record<MeasureId, string>;

/** Not begun, under way, all there. */
export type Stage = 'todo' | 'doing' | 'done';
export const stageOf = (progress: number): Stage => (progress >= 1 ? 'done' : progress > 0 ? 'doing' : 'todo');
