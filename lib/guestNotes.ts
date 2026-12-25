// Glucose, insulin, carbs and meals noted on this phone before any account took them (D-19): nothing of
// them is sent until the person has said, once, "add them to this account" or "leave them on this phone".
// Pure and unit-tested; lib/sync.ts obeys, components/GuestNotes.tsx asks.

/**
 * `owner`: the account the question is settled for. `asking`: the account it was put to and not yet answered by.
 * `kept`: record keys that stay here, whoever signs in.
 */
export type GuestNotes = { owner?: string; asking?: string; kept: string[] };

const NOTE = /^(entry|food|meal)\//;
export const noteKeys = (local: Record<string, unknown>) => Object.keys(local).filter((k) => NOTE.test(k));

export function readGuestNotes(raw: string | null): GuestNotes {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<GuestNotes> | null;
    return { owner: typeof v?.owner === 'string' ? v.owner : undefined, asking: typeof v?.asking === 'string' ? v.asking : undefined, kept: Array.isArray(v?.kept) ? v.kept.filter((k) => typeof k === 'string') : [] };
  } catch {
    return { kept: [] };
  }
}

/**
 * Which notes wait for the answer of the person signing in as `userId`. None once settled for them, nor on a
 * device that already synced with this account (`synced`): those notes are the account's. A question already
 * put stays put, although the rest of the device syncs meanwhile.
 */
export function pendingNotes(state: GuestNotes, userId: string, local: Record<string, unknown>, synced: boolean): string[] {
  if (state.owner === userId || (synced && state.asking !== userId)) return [];
  const kept = new Set(state.kept);
  return noteKeys(local).filter((k) => !kept.has(k));
}

/** The records as sync may see them. One already known online is never hidden: it would read as deleted. */
export function withoutHeld<T>(local: Record<string, T>, held: readonly string[], known: Record<string, string>): Record<string, T> {
  const out = { ...local };
  for (const k of held) if (!(k in known)) delete out[k];
  return out;
}
