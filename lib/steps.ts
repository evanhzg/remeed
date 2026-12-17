// How much one tap on − or + changes a value, so that values are stepped rather than typed.

/** Units counted in fractions; anything else (pages, €, glasses) goes by whole numbers. */
const FINE = ['km', 'kg', 'l', 'h', 'm', 'mi', 'lb', 'heure', 'heures', 'litre', 'litres', 'hour', 'hours'];
const SMALL = ['g', 'mg', 'ml'];

const round = (n: number) => Math.round(n * 1000) / 1000;

/** For a value on its way to `target`: about 20 to 50 taps at most, in round numbers. */
export function amountInc(target: number, unit?: string): number {
  const fine = FINE.includes((unit ?? '').trim().toLowerCase());
  if (target > 0 && target < 1) return 0.1;
  if (target <= 5) return fine ? 0.1 : 1;
  if (target <= 20) return fine ? 0.5 : 1;
  if (target <= 60) return 1;
  if (target <= 200) return 5;
  if (target <= 600) return 10;
  if (target <= 2000) return 50;
  return 10 ** Math.floor(Math.log10(target)) / 10;
}

/** For a target being chosen. */
export function targetInc(value: number): number {
  if (value < 20) return 1;
  if (value < 100) return 5;
  if (value < 500) return 10;
  if (value < 2000) return 50;
  return 10 ** Math.floor(Math.log10(value)) / 10;
}

/** For a quantity on a shopping list. */
export function qtyInc(value: number, unit?: string): number {
  const u = (unit ?? '').trim().toLowerCase();
  if (SMALL.includes(u)) return value >= 500 ? 100 : 50;
  if (u === 'cl') return 25;
  if (u === 'kg' || u === 'l') return 0.5;
  return 1;
}

/** For a duration in seconds. */
export function secInc(sec: number): number {
  if (sec < 60) return 5;
  if (sec < 180) return 15;
  if (sec < 600) return 30;
  if (sec < 3600) return 60;
  return 300;
}

/** For a weight in kg: small dumbbells by 1, bars by 2.5. */
export const kgInc = (kg: number) => (kg < 10 ? 1 : 2.5);

/**
 * The next value up or down, landing on a multiple of the step ("7 km" by 0.5
 * stays on halves, "520 g" by 100 goes to 600). `inc` may depend on the value:
 * going down uses the step of where it lands.
 */
export function stepTo(value: number, dir: -1 | 1, inc: number | ((v: number) => number), min = 0, max = Infinity): number {
  const by = typeof inc === 'number' ? inc : dir > 0 ? inc(value) : inc(Math.max(min, value - 1e-6));
  const k = value / by;
  const next = dir > 0 ? Math.floor(round(k) + 1) * by : Math.ceil(round(k) - 1) * by;
  return round(Math.min(max, Math.max(min, next)));
}
