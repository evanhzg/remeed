// What the centre + of the tab bar offers, and how /log reads its preset.
// Pure data and parsing: the sheet itself is components/QuickAdd.tsx.

import type { InsulinType } from './diabetes';
import { guestMay } from './nav';

export type QuickAddKey = 'check' | 'glucose' | 'insulin' | 'meal' | 'reminder' | 'appointment' | 'stockItem' | 'pack' | 'listItem' | 'goal';
export type QuickAdd = { key: QuickAddKey; group: 'health' | 'organise'; icon: string; href: string; rare?: true };

/** `rare`: behind "Plus", so that the everyday ones are found at a glance. */
export const QUICK_ADD: QuickAdd[] = [
  { key: 'glucose', group: 'health', icon: 'water', href: '/log?focus=glucose' },
  { key: 'insulin', group: 'health', icon: 'eyedrop', href: '/log?focus=insulin' },
  { key: 'meal', group: 'health', icon: 'restaurant', href: '/log?focus=carbs' },
  { key: 'check', group: 'health', icon: 'happy', href: '/check' },
  { key: 'reminder', group: 'organise', icon: 'notifications', href: '/reminder' },
  { key: 'appointment', group: 'organise', icon: 'medkit', href: '/reminder?kind=appointment', rare: true },
  { key: 'stockItem', group: 'organise', icon: 'cube', href: '/add' },
  { key: 'pack', group: 'organise', icon: 'gift', href: '/stock?pack=1', rare: true },
  { key: 'listItem', group: 'organise', icon: 'list', href: '/lists?add=1' },
  { key: 'goal', group: 'organise', icon: 'flag', href: '/goals?add=1', rare: true },
];

/** The actions that make sense for this person. Without an account, only those whose screen opens. */
export const quickAdds = (has: { diabetes: boolean; checks: boolean; guest?: boolean }): QuickAdd[] =>
  QUICK_ADD.filter((a) => (a.key === 'check' ? has.checks : a.group === 'health' ? has.diabetes : true) && (!has.guest || guestMay(a.href.split('?')[0])));

export type LogFocus = 'glucose' | 'carbs' | 'insulin';

/**
 * /log?insulin=basal|rapid presets the insulin type (notification and widget
 * links) and focuses the units; /log?focus=glucose|carbs|insulin (quick add)
 * focuses that field. Anything else: a new reading, glucose first.
 */
export function logPreset(params: { insulin?: string | string[]; focus?: string | string[] }): { insulin?: InsulinType; focus: LogFocus } {
  const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);
  const ins = one(params.insulin);
  const insulin = ins === 'basal' || ins === 'rapid' ? ins : undefined;
  const f = one(params.focus);
  const focus: LogFocus = f === 'glucose' || f === 'carbs' || f === 'insulin' ? f : insulin === 'basal' ? 'insulin' : 'glucose';
  return { insulin, focus };
}
