// Glucose, insulin, carbs and meals noted on this phone without an account (D-19): nothing of them is sent
// until the person has said, once, "add them to this account" or "leave them on this phone".
// Pure and unit-tested; lib/sync.ts obeys, components/GuestNotes.tsx asks.

export type GuestNotes = {
  /** The account signed in, as last seen. */
  user?: string;
  /** The account the question is settled for. */
  owner?: string;
  /** The account it was put to and not yet answered by, and the notes it is about. */
  asking?: string;
  pending: string[];
  /** Left on this phone: never sent, whoever signs in. */
  kept: string[];
  /** Notes each account had when it signed out: its own, never sent to another nor asked about. */
  of: Record<string, string[]>;
};

export const NO_NOTES: GuestNotes = { pending: [], kept: [], of: {} };

const NOTE = /^(entry|food|meal)\//;
export const noteKeys = (local: Record<string, unknown>) => Object.keys(local).filter((k) => NOTE.test(k));

const text = (v: unknown) => (typeof v === 'string' ? v : undefined);
const keys = (v: unknown) => (Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : []);

/** null: nothing recorded on this device yet. */
export function readGuestNotes(raw: string | null): GuestNotes | null {
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw) as Partial<GuestNotes> | null;
    const of = Object.entries(v?.of ?? {}).map(([user, list]) => [user, keys(list)]);
    return { user: text(v?.user), owner: text(v?.owner), asking: text(v?.asking), pending: keys(v?.pending), kept: keys(v?.kept), of: Object.fromEntries(of) };
  } catch {
    return NO_NOTES;
  }
}

const others = (state: GuestNotes, userId: string) => Object.entries(state.of).flatMap(([user, list]) => (user === userId ? [] : list));

/**
 * Someone is signed in: which notes wait for their answer (`ask`), which may not be sent (`held`), and the
 * state to keep. The question is about the notes there when it is first put; what is noted signed in after
 * that is the account's. `synced`: this device has synced with this account before.
 */
export function signedIn(before: GuestNotes | null, userId: string, local: Record<string, unknown>, synced: boolean): { state: GuestNotes; ask: string[]; held: string[] } {
  // Nothing recorded and already signed in: from before guests could note anything. All of it is theirs.
  const s: GuestNotes = { ...(before ?? { ...NO_NOTES, owner: userId }), user: userId };
  const notes = noteKeys(local);
  const kept = new Set(s.kept);
  let ask: string[] = [];
  if (s.owner !== userId) {
    if (s.asking === userId) {
      const there = new Set(notes);
      ask = s.pending.filter((k) => there.has(k) && !kept.has(k));
    } else if (!synced || s.of[userId]) {
      const taken = new Set(Object.values(s.of).flat());
      ask = notes.filter((k) => !kept.has(k) && !taken.has(k));
    }
  }
  const state: GuestNotes = ask.length ? { ...s, asking: userId, pending: ask } : { ...s, owner: userId, asking: undefined, pending: [] };
  return { state, ask, held: [...state.kept, ...others(state, userId), ...ask] };
}

/** Signed out, the data staying here: what is there is that account's, but for what still waits for an answer. */
export function signedOut(before: GuestNotes | null, local: Record<string, unknown>): GuestNotes {
  const s = before ?? NO_NOTES;
  if (!s.user) return s;
  const not = new Set([...s.kept, ...s.pending, ...others(s, s.user)]);
  const mine = noteKeys(local).filter((k) => !not.has(k));
  return { kept: s.kept, pending: [], of: { ...s.of, [s.user]: [...new Set([...(s.of[s.user] ?? []), ...mine])] } };
}

/** The account was deleted: its notes left here are in none, and are asked about like a guest's. */
export function forgetAccount(s: GuestNotes, userId: string): GuestNotes {
  const of = Object.fromEntries(Object.entries(s.of).filter(([user]) => user !== userId));
  return { ...s, of, user: s.user === userId ? undefined : s.user, owner: s.owner === userId ? undefined : s.owner };
}

/** The answer to the question: add them, or leave them on this phone. */
export const answered = (s: GuestNotes, userId: string, ask: readonly string[], add: boolean): GuestNotes => ({
  ...s,
  owner: userId,
  asking: undefined,
  pending: [],
  kept: add ? s.kept : [...new Set([...s.kept, ...ask])],
});

/** The records as sync may see them. One already known online is never hidden: it would read as deleted. */
export function withoutHeld<T>(local: Record<string, T>, held: readonly string[], known: Record<string, string>): Record<string, T> {
  const out = { ...local };
  for (const k of held) if (!(k in known)) delete out[k];
  return out;
}
