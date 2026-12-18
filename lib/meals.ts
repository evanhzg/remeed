// Saved foods and meals for carb counting. Pure, so it can be tested without a device.

export type Usage = { uses: number; lastUsed?: string };
/** `carbs` is grams per portion. */
export type Food = Usage & { id: string; name: string; carbs: number; portionLabel?: string };
export type MealItem = { foodId: string; portions: number };
export type Meal = Usage & { id: string; name: string; items: MealItem[] };

/** A food or a meal, as something you can add to the carbs field. */
export type Option = Usage & {
  id: string;
  name: string;
  /** Per portion (a meal counts as one). */
  carbs: number;
  portionLabel?: string;
  /** Foods whose stats move when this is used. */
  foodIds: string[];
};

/** A selection in Saisie: how many portions of which option. */
export type Pick = { id: string; portions: number };

export const round1 = (n: number) => Math.round(n * 10) / 10;

export function totalCarbs(items: readonly MealItem[], foods: readonly Food[]): number {
  return round1(items.reduce((sum, i) => sum + i.portions * (foods.find((f) => f.id === i.foodId)?.carbs ?? 0), 0));
}

export function options(foods: readonly Food[], meals: readonly Meal[]): Option[] {
  return [
    ...foods.map((f) => ({ ...f, foodIds: [f.id] })),
    ...meals.map(({ items, ...m }) => ({ ...m, carbs: totalCarbs(items, foods), foodIds: items.map((i) => i.foodId) })),
  ];
}

/** Most used first, then most recent, then by name. */
export function byUse<T extends Usage & { name: string }>(list: readonly T[]): T[] {
  return [...list].sort(
    (a, b) => b.uses - a.uses || (b.lastUsed ?? '').localeCompare(a.lastUsed ?? '') || a.name.localeCompare(b.name),
  );
}

export const fold = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').trim();

/** Accent- and case-insensitive: "pates" finds "Pâtes". */
export function search<T extends { name: string }>(list: readonly T[], query: string): T[] {
  const q = fold(query);
  return q ? list.filter((x) => fold(x.name).includes(q)) : [...list];
}

/** Adds portions (may be negative) to a selection; a pick that reaches zero is dropped. */
export function addPortions(picks: readonly Pick[], id: string, portions: number): Pick[] {
  const have = picks.find((p) => p.id === id);
  if (!have) return portions > 0 ? [...picks, { id, portions }] : [...picks];
  return picks.map((p) => (p.id === id ? { ...p, portions: p.portions + portions } : p)).filter((p) => p.portions > 0);
}
