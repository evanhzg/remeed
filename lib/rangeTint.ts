// The tint of Today's glow: the zone of the last reading, while it is recent.
// Decoration only; the figures, arrows, words and alerts are the information.
// Pure.

import { classify, type Entry, latest, type Range, type Settings } from './diabetes';

/** Older than this and the glow is neutral again: never a stale "all is well". */
export const TINT_FRESH_MS = 15 * 60_000;
/** A reading dated ahead of the clock by more than this says nothing about now. */
const AHEAD_MS = 2 * 60_000;

/** The zone to tint with and until when, or null. */
export function tintZone(entries: Entry[], settings: Settings, now: number): { range: Range; until: number } | null {
  const last = latest(entries, 'glucose');
  if (!last) return null;
  const at = Date.parse(last.at);
  if (!(now - at < TINT_FRESH_MS && at - now <= AHEAD_MS)) return null;
  return { range: classify(last.value, settings), until: at + TINT_FRESH_MS };
}

/** How strong the two glows are, faint enough that no text reads less well. */
export const TINT_ALPHA = { light: { top: 0.07, bottom: 0.05 }, dark: { top: 0.13, bottom: 0.06 } } as const;
