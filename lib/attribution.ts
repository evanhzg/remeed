// Who did what on a goal's steps. New optional fields on a step, set on every
// change by the acting user's id ('me' when signed out):
//   check / timer   doneBy   who ticked it, or ended the timer
//   slider          stopBy   who reached each stop (index = stop; '' = unknown)
//   counter/number  contrib  each person's increments, id → amount
// Pure: the store and the circle view both write what `attribute` returns.

import { stepProgress, type Step } from './goals';

/** The acting user's id when signed out. */
export const ME = 'me';

/** The owner's account for what was written as 'me' (signed out, or before sign-in). */
export const resolveWho = (by: string | undefined, ownerId: string): string => (!by || by === ME ? ownerId : by);

const clampStop = (s: Step, n: number) => Math.min(Math.max(s.stop ?? 0, 0), Math.max(n - 1, 0));
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * The attribution fields to add to `patch` when `actor` applies it to `step`.
 * Changes that touch none of the step's progress add nothing.
 */
export function attribute(step: Step, patch: Partial<Step>, actor: string): Partial<Step> {
  if (patch.kind && patch.kind !== step.kind) return {};
  switch (step.kind) {
    case 'check':
    case 'timer': {
      if (patch.done === undefined || !!patch.done === !!step.done) return {};
      return { doneBy: patch.done ? actor : undefined };
    }
    case 'slider': {
      if (patch.stop === undefined) return {};
      const n = (patch.stops ?? step.stops)?.length ?? 0;
      const from = clampStop(step, n);
      const to = clampStop({ ...step, stop: patch.stop }, n);
      if (to === from) return {};
      if (to === 0) return { stopBy: undefined };
      const old = step.stopBy ?? [];
      return { stopBy: Array.from({ length: to + 1 }, (_, i) => (i === 0 ? '' : i <= from ? old[i] ?? '' : actor)) };
    }
    case 'counter':
    case 'number': {
      if (patch.value === undefined) return {};
      const delta = round(Math.max(0, patch.value) - Math.max(0, step.value ?? 0));
      if (delta === 0) return {};
      const contrib = { ...step.contrib };
      if (delta > 0) contrib[actor] = round((contrib[actor] ?? 0) + delta);
      else {
        // Taking some back: the actor's own share first, then the others' (by id).
        let left = -delta;
        for (const id of [actor, ...Object.keys(contrib).filter((k) => k !== actor).sort()]) {
          const take = Math.min(contrib[id] ?? 0, left);
          if (take > 0) contrib[id] = round(contrib[id] - take);
          left = round(left - take);
          if (left <= 0) break;
        }
        for (const id of Object.keys(contrib)) if (contrib[id] <= 0) delete contrib[id];
      }
      return { contrib: Object.keys(contrib).length ? contrib : undefined };
    }
    default:
      return {};
  }
}

/** A person's share of progress, in whole steps ('' = progress nobody is credited for). */
export type Share = { who: string; share: number };

/** How a step's progress (0 to 1) divides between the people who made it. Sums to stepProgress. */
export function stepShares(step: Step, ownerId: string): Share[] {
  const total = stepProgress(step);
  if (total <= 0) return [];
  const add = (acc: Map<string, number>, who: string, v: number) => acc.set(who, round((acc.get(who) ?? 0) + v));
  const acc = new Map<string, number>();
  if (step.kind === 'check' || step.kind === 'timer') add(acc, step.doneBy ? resolveWho(step.doneBy, ownerId) : '', 1);
  else if (step.kind === 'slider') {
    const n = step.stops?.length ?? 0;
    const at = clampStop(step, n);
    const per = 1 / (n - 1);
    for (let i = 1; i <= at; i++) add(acc, step.stopBy?.[i] ? resolveWho(step.stopBy[i], ownerId) : '', per);
  } else {
    const target = step.target ?? 0;
    let credited = 0;
    for (const [id, v] of Object.entries(step.contrib ?? {})) {
      const part = Math.min(Math.max(v, 0) / target, total - credited);
      if (part <= 0) continue;
      credited += part;
      add(acc, resolveWho(id, ownerId), part);
    }
    if (total - credited > 1e-9) add(acc, '', total - credited);
  }
  return [...acc].map(([who, share]) => ({ who, share })).sort((a, b) => (a.who === '' ? 1 : b.who === '' ? -1 : a.who.localeCompare(b.who)));
}

/** A goal's progress bar as segments: each person's share of the whole bar (fractions, '' = uncredited). */
export function goalShares(steps: Step[], ownerId: string): Share[] {
  if (!steps.length) return [];
  const acc = new Map<string, number>();
  for (const s of steps) for (const { who, share } of stepShares(s, ownerId)) acc.set(who, (acc.get(who) ?? 0) + share / steps.length);
  return [...acc].map(([who, share]) => ({ who, share })).sort((a, b) => (a.who === '' ? 1 : b.who === '' ? -1 : a.who.localeCompare(b.who)));
}

/** Everyone credited on these steps (resolved to accounts), sorted. */
export function actorsOf(steps: Step[], ownerId: string): string[] {
  const out = new Set<string>();
  for (const s of steps) {
    if (s.doneBy) out.add(resolveWho(s.doneBy, ownerId));
    for (const w of s.stopBy ?? []) if (w) out.add(resolveWho(w, ownerId));
    for (const w of Object.keys(s.contrib ?? {})) out.add(resolveWho(w, ownerId));
  }
  return [...out].sort();
}

/** Someone other than the owner acted on these steps. */
export const othersActed = (steps: Step[], ownerId: string) => actorsOf(steps, ownerId).some((w) => w !== ownerId);

