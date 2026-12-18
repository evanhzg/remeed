// Shortcut links: /log?carbs=45&insulin=4.5&type=rapid&glucose=142&note=…&save=1 prefills the
// log; with save=1 the person confirms once. Nothing is ever saved by the link alone. Pure.

import type { InsulinType } from './diabetes';

/** The texts as they would be typed: the form checks them like typed ones. */
export type QuickLink = { glucose: string; carbs: string; units: string; type?: InsulinType; note: string; save: boolean };

type Params = Partial<Record<'glucose' | 'carbs' | 'insulin' | 'type' | 'note' | 'save', string | string[]>>;

const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v)?.trim() ?? '';
const isType = (v: string): v is InsulinType => v === 'rapid' || v === 'basal';

/** `insulin` is a number of units, or (the older links) the type alone. */
export function readQuickLink(p: Params): QuickLink {
  const insulin = one(p.insulin);
  const type = one(p.type);
  return {
    glucose: one(p.glucose),
    carbs: one(p.carbs),
    units: isType(insulin) ? '' : insulin,
    type: isType(type) ? type : isType(insulin) ? insulin : undefined,
    note: one(p.note).slice(0, 200),
    save: one(p.save) === '1',
  };
}

export function quickLink(origin: string, params: Record<string, string | number>): string {
  const q = Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  return `${origin}/log${q ? `?${q}` : ''}`;
}
