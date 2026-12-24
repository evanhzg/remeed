// Typed numbers: kept as typed, or refused with a reason. Never rounded, clamped or replaced. Pure.

import { parseNumber } from './diabetes';
import { isFr } from './i18n';

export const MAX_AMOUNT = 999_999;

export type Rule = {
  /** No decimals. */
  whole?: boolean;
  /** Zero is refused too. */
  positive?: boolean;
  /** Empty is refused (a field that comes filled in). */
  required?: boolean;
  max?: number;
};

export type InputError = 'required' | 'number' | 'whole' | 'zero' | 'max';

/**
 * What a field means: its value (none when empty), or why it can't be saved. "2,5" and "2.5" both work.
 * Outside French, "1,000" is a thousand to the person typing it: refused rather than saved as 1.
 */
export function readAmount(text: string | undefined, rule: Rule = {}, french: boolean = isFr): { value?: number; error?: InputError } {
  if (!text?.trim()) return rule.required ? { error: 'required' } : {};
  const value = parseNumber(text);
  if (value === undefined || (!french && /^[1-9]\d{0,2},\d{3}$/.test(text.trim()))) return { error: 'number' };
  if (value > (rule.max ?? MAX_AMOUNT)) return { error: 'max' };
  if (rule.whole && !Number.isInteger(value)) return { error: 'whole' };
  if (rule.positive && value === 0) return { error: 'zero' };
  return { value };
}

/** The value of a field already checked. */
export const amountOf = (text: string | undefined, rule?: Rule) => readAmount(text, rule).value;

/** The rules of the stock and reminder forms. */
export const RULES = {
  stock: {},
  perDay: { max: 10_000 },
  unitsPerDay: { max: 1000 },
  dose: { positive: true, max: 100_000 },
  container: { positive: true, max: 100_000 },
  cycle: { positive: true, max: 3650 },
  days: { whole: true, positive: true, max: 3650 },
  lead: { whole: true, max: 3650 },
  hours: { max: 1000 },
  box: { whole: true, max: 100_000 },
} satisfies Record<string, Rule>;

/** Is any of these fields unsavable? Pairs of [text, rule]. */
export const anyInvalid = (...fields: [string | undefined, Rule][]) => fields.some(([text, rule]) => !!readAmount(text, rule).error);
