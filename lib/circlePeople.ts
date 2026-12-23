// The circle as people: one card each, even when sharing goes both ways.

import type { Message, Share } from './circle';
import { NO_WORDS, type Words } from './circlePresets';
import { lastSeen, type SeenRow } from './seenText';

export type Link = Pick<Share, 'owner_id' | 'member_id' | 'role' | 'scopes' | 'notify' | 'created_at'>;
export type Profiles = Record<string, { name: string; color: string | null }>;
export type Said = Pick<Message, 'owner_id' | 'thread' | 'author_id' | 'created_at'>;

export type PeopleInput = {
  me: string;
  /** Shares I own: what each person sees at my place. */
  mine: Link[];
  /** Shares where I am the member: what I see at theirs. */
  theirs: Link[];
  profiles: Profiles;
  /** My own words, by person. */
  words: Record<string, Words>;
  /** Openings of my space; null when it can't be told. */
  seen: SeenRow[] | null;
  /** Recent messages I can read, written by others. */
  said: Said[];
  /** `${owner}|${thread}` → when I last had that discussion open, on this device. */
  read: Record<string, string>;
  /** Nothing older than this counts as unread. */
  since: string;
  /** People whose page was opened on this device. */
  visited: Record<string, boolean>;
  now: number;
};

export type Unread = { owner: string; thread: string; count: number; at: string };

export type CirclePerson = {
  id: string;
  /** What I call them, else their own name, else ''. */
  name: string;
  profileName: string;
  color: string | null;
  words: Words;
  /** What they see at my place. */
  mine?: Link;
  /** What I see at theirs. */
  theirs?: Link;
  /** When they last opened my space; null: not yet; undefined: nothing to tell. */
  seenAt: string | null | undefined;
  /** Newest first. */
  unread: Unread[];
  /** Joined lately, and not looked at yet. */
  isNew: boolean;
};

/** "New" for this long after they accepted. */
export const NEW_MS = 14 * 86_400_000;

export const readKey = (owner: string, thread: string) => `${owner}|${thread}`;

export function unreadFrom(said: Said[], author: string, read: Record<string, string>, since: string): Unread[] {
  const threads = new Map<string, Unread>();
  for (const m of said) {
    if (m.author_id !== author) continue;
    const key = readKey(m.owner_id, m.thread);
    if (Date.parse(m.created_at) <= Date.parse(read[key] ?? since)) continue;
    const t = threads.get(key);
    if (!t) threads.set(key, { owner: m.owner_id, thread: m.thread, count: 1, at: m.created_at });
    else threads.set(key, { ...t, count: t.count + 1, at: Date.parse(m.created_at) > Date.parse(t.at) ? m.created_at : t.at });
  }
  return [...threads.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export const unreadCount = (p: CirclePerson) => p.unread.reduce((n, u) => n + u.count, 0);
const waits = (p: CirclePerson) => (p.isNew || p.unread.length ? 1 : 0);

/** One per person; who needs an answer first, then by name. */
export function groupPeople(input: PeopleInput): CirclePerson[] {
  const { me, mine, theirs, profiles, words, seen, said, read, since, visited, now } = input;
  const byId = new Map<string, { mine?: Link; theirs?: Link }>();
  for (const s of mine) if (s.owner_id === me) byId.set(s.member_id, { ...byId.get(s.member_id), mine: s });
  for (const s of theirs) if (s.member_id === me) byId.set(s.owner_id, { ...byId.get(s.owner_id), theirs: s });

  const people = [...byId].map(([id, links]): CirclePerson => {
    const own = words[id] ?? NO_WORDS;
    const profileName = profiles[id]?.name ?? '';
    // New from the first link between us, not from a second one added later.
    const first = Math.min(...[links.mine, links.theirs].map((l) => (l?.created_at ? Date.parse(l.created_at) : Infinity)));
    return {
      id,
      name: own.nickname || profileName,
      profileName,
      color: profiles[id]?.color ?? null,
      words: own,
      ...links,
      seenAt: seen && links.mine ? lastSeen(seen, id, links.mine.scopes).latest : undefined,
      unread: unreadFrom(said, id, read, since),
      isNew: !visited[id] && now - first < NEW_MS,
    };
  });
  return people.sort((a, b) => waits(b) - waits(a) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** How long an invitation still works. */
export function remaining(expiresAt: string, now: number): { unit: 'days' | 'hours' | 'soon'; n: number } {
  const ms = Date.parse(expiresAt) - now;
  // Just made, it says 7 days: round to the nearest day while there is more than one.
  if (ms >= 36 * 3_600_000) return { unit: 'days', n: Math.round(ms / 86_400_000) };
  if (ms >= 3_600_000) return { unit: 'hours', n: Math.round(ms / 3_600_000) };
  return { unit: 'soon', n: 0 };
}
