// Changes to lists others share with me, waiting on this phone for the network: which goes next,
// what an answer means, and what the list shows meanwhile. Pure and unit-tested;
// lib/sharedLists.ts keeps them and sends them.
//
// A change is the whole entry as it should be, written by its id: sent again after an answer that
// got lost, it lands on the same row, never as a second one. A newer change to the same entry
// replaces the one waiting. Like the chat's outbox (lib/outbox.ts), with its answers and waits.

import type { ListItem } from './lists';
import { verdict as answerOf, type Answer, type Verdict, waitAfter, type Why } from './outbox';

export type Waiting = {
  /** `${owner}|${entry id}`: one waits per entry. */
  key: string;
  /** The account that made it: never sent, nor shown, under another. */
  me: string;
  owner: string;
  entry: ListItem;
  /** Not in the owner's records when first changed here: inserted. Otherwise only updated while still there. */
  isNew?: boolean;
  /** When it was made, epoch ms. */
  at: number;
  tries: number;
  /** Not before (epoch ms). */
  nextAt: number;
  state: 'waiting' | 'refused';
  why?: Why;
};

export const keyOf = (owner: string, entryId: string) => `${owner}|${entryId}`;

/** The queue with this change in it, replacing what waited for the same entry (a new entry stays new until it is sent). */
export function enqueue(list: Waiting[], me: string, owner: string, entry: ListItem, now: number, isNew = false): Waiting[] {
  const key = keyOf(owner, entry.id);
  const before = list.find((w) => w.key === key && w.state === 'waiting');
  const fresh = isNew || !!before?.isNew;
  return [...list.filter((w) => w.key !== key), { key, me, owner, entry, ...(fresh ? { isNew: true } : {}), at: now, tries: 0, nextAt: 0, state: 'waiting' }];
}

/** The next that may go now, oldest first. */
export const nextUp = (list: Waiting[], me: string, now: number): Waiting | undefined => list.find((w) => w.me === me && w.state === 'waiting' && w.nextAt <= now);

/** When to look again (epoch ms), or null when nothing waits. */
export function wakeAt(list: Waiting[], me: string): number | null {
  const at = list.filter((w) => w.me === me && w.state === 'waiting').map((w) => w.nextAt);
  return at.length ? Math.min(...at) : null;
}

/** The entry's owner removed it: the change has nowhere to go, and leaves the queue. */
export const GONE = 'gone';
export const verdict = (a: Answer): Verdict => (a.code === GONE ? { is: 'sent' } : answerOf(a));

/**
 * The queue after an answer about `key`. A newer change made while it was on its way stays: only
 * the very change that was sent leaves.
 */
export function settle(list: Waiting[], sent: Waiting, v: Verdict, now: number): Waiting[] {
  const w = list.find((x) => x.key === sent.key);
  if (!w || w.at !== sent.at) return list;
  if (v.is === 'sent') return list.filter((x) => x !== w);
  if (v.is === 'refused') return list.map((x) => (x === w ? { ...x, state: 'refused' as const, why: v.why } : x));
  const tries = w.tries + 1;
  return list.map((x) => (x === w ? { ...x, tries, nextAt: now + waitAfter(tries) } : x));
}

/** The network is back: no need to wait for the delay. */
export const wake = (list: Waiting[]): Waiting[] => (list.some((w) => w.state === 'waiting' && w.nextAt) ? list.map((w) => (w.state === 'waiting' ? { ...w, nextAt: 0 } : w)) : list);

/** An owner stopped sharing: what waited for them can't go. */
export const refuseFor = (list: Waiting[], owners: ReadonlySet<string>, me: string): Waiting[] =>
  list.some((w) => w.me === me && w.state === 'waiting' && !owners.has(w.owner)) ? list.map((w) => (w.me === me && w.state === 'waiting' && !owners.has(w.owner) ? { ...w, state: 'refused' as const, why: 'access' as const } : w)) : list;

/** What the server said, with my changes still waiting on top: a load never takes back what I just did. */
export function withWaiting(entries: ListItem[], list: Waiting[], me: string, owner: string): ListItem[] {
  const mine = list.filter((w) => w.me === me && w.owner === owner && w.state === 'waiting');
  if (!mine.length) return entries;
  const byId = new Map(mine.map((w) => [w.entry.id, w.entry]));
  return [...entries.map((e) => byId.get(e.id) ?? e), ...mine.filter((w) => !entries.some((e) => e.id === w.entry.id)).map((w) => w.entry)];
}

/** Not on the server yet, as far as this phone knows. */
export const unsent = (list: Waiting[], me: string): Waiting[] => list.filter((w) => w.me === me);

const text = (v: unknown): v is string => typeof v === 'string';
/** What was saved, without anything broken. */
export function cleanQueue(raw: unknown): Waiting[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Partial<Waiting>[]).flatMap((w) =>
    w && text(w.key) && text(w.me) && text(w.owner) && w.entry && text(w.entry.id) && text(w.entry.listId)
      ? [{
          key: w.key, me: w.me, owner: w.owner, entry: w.entry, ...(w.isNew ? { isNew: true } : {}),
          at: Number(w.at) || 0, tries: Number(w.tries) || 0, nextAt: Number(w.nextAt) || 0,
          state: w.state === 'refused' ? ('refused' as const) : ('waiting' as const),
          ...(w.state === 'refused' ? { why: w.why ?? ('other' as const) } : {}),
        }]
      : [],
  );
}
