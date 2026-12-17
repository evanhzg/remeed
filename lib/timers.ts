// Timer steps: a pure state machine over the step's own fields.
//   idle     durationSec only
//   running  endsAt (epoch ms): the clock keeps going while the app is closed
//   paused   leftSec: what remained when it was paused
//   done     done = true (finished or quick-ended)
// Every function returns the fields to write, never mutates.

import type { Step } from './goals';

export type TimerState = 'idle' | 'running' | 'paused' | 'done';
type T = Pick<Step, 'done' | 'durationSec' | 'endsAt' | 'leftSec'>;

export const MAX_TIMER_SEC = 24 * 3600;
export const DEFAULT_TIMER_SEC = 5 * 60;

export function timerState(s: T): TimerState {
  if (s.done) return 'done';
  if (s.endsAt !== undefined) return 'running';
  if (s.leftSec !== undefined) return 'paused';
  return 'idle';
}

/** Whole seconds left, rounded up so the display reaches 0:00 exactly when it rings. */
export function timerLeft(s: T, now: number): number {
  switch (timerState(s)) {
    case 'done':
      return 0;
    case 'running':
      return Math.max(0, Math.ceil((s.endsAt! - now) / 1000));
    case 'paused':
      return Math.max(0, s.leftSec!);
    default:
      return Math.max(0, s.durationSec ?? 0);
  }
}

/** Running and its end has come. */
export const timerExpired = (s: T, now: number) => timerState(s) === 'running' && s.endsAt! <= now;

export const startTimer = (s: T, now: number): Partial<Step> => {
  const left = timerState(s) === 'paused' ? s.leftSec! : (s.durationSec ?? 0);
  return left > 0 ? { endsAt: now + left * 1000, leftSec: undefined, done: false } : {};
};

export const pauseTimer = (s: T, now: number): Partial<Step> =>
  timerState(s) === 'running' ? { leftSec: timerLeft(s, now), endsAt: undefined } : {};

/** Quick end, or the end reached: done now. */
export const finishTimer = (): Partial<Step> => ({ done: true, endsAt: undefined, leftSec: undefined });

export const resetTimer = (): Partial<Step> => ({ done: false, endsAt: undefined, leftSec: undefined });

/** "5:00", "1:05:00". */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

/**
 * What the person types for a duration: "25" = minutes, "1:30" = minutes and
 * seconds, "1:00:00" = hours, minutes, seconds. 1 second to 24 hours.
 */
export function parseDuration(text: string): number | undefined {
  const t = text.trim().replace(',', '.');
  if (!t) return undefined;
  let sec: number;
  if (t.includes(':')) {
    const parts = t.split(':');
    if (parts.length > 3 || parts.some((p) => !/^\d{1,2}$/.test(p) && !(p === parts[0] && /^\d+$/.test(p)))) return undefined;
    const n = parts.map(Number);
    sec = n.length === 3 ? n[0] * 3600 + n[1] * 60 + n[2] : n[0] * 60 + n[1];
  } else {
    if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
    sec = Math.round(Number(t) * 60);
  }
  return sec >= 1 && sec <= MAX_TIMER_SEC ? sec : undefined;
}

/** The editable text of a duration: minutes, or mm:ss when not whole. */
export const durationText = (sec: number) => (sec % 60 === 0 ? String(sec / 60) : formatClock(sec));
