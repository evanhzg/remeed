// Messages waiting to leave this device: which goes next, and what an answer means. Pure and
// unit-tested; lib/outboxStore.ts keeps them and sends them.
//
// Each carries an id made here, unique in the database: sent again after an answer that got lost,
// it is refused as a duplicate, which means it had arrived.

export type Why = 'access' | 'consent' | 'long' | 'photos' | 'lost' | 'other';
export type Outgoing = {
  id: string;
  /** The account that wrote it: never sent, nor shown, under another. */
  me: string;
  owner: string;
  thread: string;
  body: string;
  remindAt: string | null;
  /** Its photo waits in the browser's database, under the same id. */
  photo?: boolean;
  /** When it was written, epoch ms. */
  at: number;
  tries: number;
  /** Not before (epoch ms). */
  nextAt: number;
  state: 'waiting' | 'refused' | 'sent';
  why?: Why;
};

/** The server's answer, as supabase-js gives it. `status` 0: there was none. */
export type Answer = { status?: number; code?: string; message?: string };
/** Taken: the same mark as a duplicate's code, which means the same. */
export const SENT = '23505';
export type Verdict = { is: 'sent' } | { is: 'again'; /** Nobody answered: no use trying the next one either. */ offline: boolean } | { is: 'refused'; why: Why };

const SEC = 1000;
const WAITS = [5 * SEC, 15 * SEC, 30 * SEC, 60 * SEC, 2 * 60 * SEC, 5 * 60 * SEC, 10 * 60 * SEC, 15 * 60 * SEC];
/** How long to wait after the `tries`-th failure. */
export const waitAfter = (tries: number) => WAITS[Math.min(Math.max(tries, 1), WAITS.length) - 1];

export function verdict(a: Answer): Verdict {
  const { status = 0, code = '', message = '' } = a;
  if (code === SENT) return { is: 'sent' };
  // Told apart from a refusal before the status: these come with a 400 or a 403.
  if (message.includes('other_account')) return { is: 'again', offline: false };
  if (message.includes('consent_required')) return { is: 'refused', why: 'consent' };
  if (message.includes('photo_limit')) return { is: 'refused', why: 'photos' };
  if (!status) return { is: 'again', offline: true };
  // Signed out or an expired session, too many at once, or the server's own trouble: it will pass.
  if (status === 401 || status === 408 || status === 425 || status === 429 || status >= 500) return { is: 'again', offline: false };
  if (code === '23514') return { is: 'refused', why: 'long' };
  // The rules said no, or the space is gone.
  if (code === '42501' || code === '23503') return { is: 'refused', why: 'access' };
  return { is: 'refused', why: 'other' };
}

/** The oldest that waits, thread by thread: a message never overtakes an earlier one of its thread. */
export function nextUp(list: Outgoing[], me: string, now: number, skip: ReadonlySet<string> = new Set()): Outgoing | null {
  const held = new Set<string>();
  for (const m of list) {
    if (m.me !== me || m.state !== 'waiting') continue;
    const key = `${m.owner}|${m.thread}`;
    if (held.has(key) || skip.has(key)) continue;
    if (m.nextAt <= now) return m;
    held.add(key);
  }
  return null;
}

/** When to look again (epoch ms), or null when nothing waits. */
export function wakeAt(list: Outgoing[], me: string): number | null {
  const first = new Map<string, number>();
  for (const m of list) {
    const key = `${m.owner}|${m.thread}`;
    if (m.me === me && m.state === 'waiting' && !first.has(key)) first.set(key, m.nextAt);
  }
  return first.size ? Math.min(...first.values()) : null;
}

const change = (list: Outgoing[], id: string, patch: Partial<Outgoing>) => list.map((m) => (m.id === id ? { ...m, ...patch } : m));

/** The list after an answer about `id`. */
export function settle(list: Outgoing[], id: string, v: Verdict, now: number): Outgoing[] {
  const m = list.find((x) => x.id === id);
  if (!m) return list;
  if (v.is === 'sent') return change(list, id, { state: 'sent', why: undefined });
  if (v.is === 'refused') return change(list, id, { state: 'refused', why: v.why });
  const tries = m.tries + 1;
  return change(list, id, { tries, nextAt: now + waitAfter(tries) });
}

/** "Réessayer": now, in its place. */
export const retry = (list: Outgoing[], id: string): Outgoing[] => change(list, id, { state: 'waiting', why: undefined, tries: 0, nextAt: 0 });
/** The network is back, or the app is: no need to wait for the delay. */
export const wake = (list: Outgoing[]): Outgoing[] => (list.some((m) => m.state === 'waiting' && m.nextAt) ? list.map((m) => (m.state === 'waiting' ? { ...m, nextAt: 0 } : m)) : list);
export const drop = (list: Outgoing[], ids: readonly string[]): Outgoing[] => (list.some((m) => ids.includes(m.id)) ? list.filter((m) => !ids.includes(m.id)) : list);

/** What a thread shows under its messages: mine, and not what the server already gave back. */
export const inThread = (list: Outgoing[], me: string, owner: string, thread: string, there: ReadonlySet<string>): Outgoing[] =>
  list.filter((m) => m.me === me && m.owner === owner && m.thread === thread && !there.has(m.id));

/** Not on the server yet, as far as this device knows. */
export const pending = (list: Outgoing[], me: string): Outgoing[] => list.filter((m) => m.me === me && m.state !== 'sent');

const text = (v: unknown): v is string => typeof v === 'string';
/** What was saved, without anything broken; what had left is not kept. */
export function cleanOutbox(raw: unknown): Outgoing[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Partial<Outgoing>[]).flatMap((m) =>
    m && text(m.id) && text(m.me) && text(m.owner) && text(m.thread) && text(m.body) && m.state !== 'sent'
      ? [{
          id: m.id, me: m.me, owner: m.owner, thread: m.thread, body: m.body,
          remindAt: text(m.remindAt) ? m.remindAt : null,
          ...(m.photo ? { photo: true } : {}),
          at: Number(m.at) || 0,
          tries: Number(m.tries) || 0,
          nextAt: Number(m.nextAt) || 0,
          state: m.state === 'refused' ? ('refused' as const) : ('waiting' as const),
          ...(m.state === 'refused' ? { why: m.why ?? ('other' as const) } : {}),
        }]
      : [],
  );
}
