import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { OUTBOX_KEY } from './backup-format';
import { post } from './circleApi';
import { type Answer, cleanOutbox, drop, nextUp, type Outgoing, pending, retry, settle, verdict, wake, wakeAt } from './outbox';
import { dropPhotos, eraseOutboxPhotos, keepPhoto, keptPhoto } from './outboxPhotos';
import type { Photo } from './photo';
import { supabase } from './supabase';

// Messages written here that the server doesn't have yet: kept on the device, sent in order as soon
// as it answers. Each belongs to the account that wrote it; another one signed in here never sends it.

type State = { list: Outgoing[] };
export const useOutbox = create<State>()(
  persist(() => ({ list: [] }) as State, {
    name: OUTBOX_KEY,
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ list: s.list.filter((m) => m.state !== 'sent') }),
    // What was written before the storage was read stays, after it.
    merge: (saved, cur) => {
      const old = cleanOutbox((saved as Partial<State> | undefined)?.list);
      return { ...cur, list: [...old, ...cur.list.filter((m) => !old.some((o) => o.id === m.id))] };
    },
  }),
);

const set = (fn: (list: Outgoing[]) => Outgoing[]) => {
  const { list } = useOutbox.getState();
  const next = fn(list);
  if (next !== list) useOutbox.setState({ list: next });
};

const who = async () => (await supabase.auth.getSession()).data.session?.user.id;

let running = false;
let again = false;
let closed = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Sends what may go now, one at a time, then sets the next look. */
export async function flushOutbox(): Promise<void> {
  if (closed || !useOutbox.persist.hasHydrated()) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  clearTimeout(timer);
  // Several tabs of the app at once: one sends, or two messages could cross.
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  try {
    if (locks) await locks.request('remeed-outbox', () => send());
    else await send();
  } catch (e) {
    console.warn('outbox', e);
  } finally {
    running = false;
  }
  if (again) {
    again = false;
    return flushOutbox();
  }
  const me = await who().catch(() => undefined);
  const at = me ? wakeAt(useOutbox.getState().list, me) : null;
  clearTimeout(timer);
  if (at !== null && !closed) timer = setTimeout(() => void flushOutbox(), Math.max(1000, at - Date.now()));
}

async function send() {
  for (;;) {
    // Asked each time: the device may have changed account since the last one.
    const me = await who();
    const m = me && !closed ? nextUp(useOutbox.getState().list, me, Date.now()) : null;
    if (!me || !m) return;
    const answer = await attempt(m);
    if (closed) return;
    // Someone else signed in while it was under way: the refusal was about them.
    const v = (await who()) === me ? verdict(answer) : ({ is: 'again', offline: true } as const);
    set((l) => (answer.message === 'photo_lost' ? l.map((x) => (x.id === m.id ? { ...x, state: 'refused' as const, why: 'lost' as const } : x)) : settle(l, m.id, v, Date.now())));
    if (v.is === 'sent') void dropPhotos([m.id]);
    if (v.is === 'again' && v.offline) return;
  }
}

async function attempt(m: Outgoing): Promise<Answer> {
  let photo: Photo | null = null;
  if (m.photo) {
    try {
      photo = await keptPhoto(m.id);
    } catch {
      return { status: 503 };
    }
    if (!photo) return { status: 400, message: 'photo_lost' };
  }
  return post(m, photo);
}

/** Written: shown at once, sent as soon as it can be. */
export async function sendLater(m: { me: string; owner: string; thread: string; body: string; remindAt: string | null; photo: Photo | null }) {
  const id = crypto.randomUUID();
  if (m.photo) await keepPhoto(id, m.photo);
  set((l) => [...l, { id, me: m.me, owner: m.owner, thread: m.thread, body: m.body.trim(), remindAt: m.remindAt, ...(m.photo ? { photo: true } : {}), at: Date.now(), tries: 0, nextAt: 0, state: 'waiting' }]);
  void flushOutbox();
}

export function resend(id: string) {
  set((l) => retry(l, id));
  void flushOutbox();
}

/** Deleted by hand, or given back by the server. */
export function forgetOutgoing(ids: readonly string[]) {
  const mine = useOutbox.getState().list.filter((m) => ids.includes(m.id));
  if (!mine.length) return;
  set((l) => drop(l, ids));
  void dropPhotos(mine.filter((m) => m.photo).map((m) => m.id));
}

/** How many of this account's messages exist only here. */
export const unsentMessages = (me: string) => pending(useOutbox.getState().list, me).length;

/** This device's data is being erased: nothing more is sent or saved. */
export async function closeOutbox() {
  closed = true;
  clearTimeout(timer);
  await eraseOutboxPhotos();
}

/** Another tab of the app wrote or sent something: what is saved is the truth, or this one would write over it. */
export function fromOtherTab(saved: string | null) {
  let list: unknown;
  try {
    list = saved && JSON.parse(saved).state?.list;
  } catch {
    return;
  }
  useOutbox.setState((s) => ({ list: [...cleanOutbox(list), ...s.list.filter((m) => m.state === 'sent')] }));
}

/** Tries again when the network or the app is back, and at sign-in. */
export function startOutbox() {
  const now = () => {
    set(wake);
    void flushOutbox();
  };
  window.addEventListener('online', now);
  window.addEventListener('storage', (e) => !closed && e.key === OUTBOX_KEY && fromOtherTab(e.newValue));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && now());
  // Outside its callback: supabase-js holds its lock while it runs.
  supabase.auth.onAuthStateChange((e) => void ((e === 'SIGNED_IN' || e === 'INITIAL_SESSION' || e === 'TOKEN_REFRESHED') && setTimeout(now, 0)));
  useOutbox.persist.onFinishHydration(now);
  if (useOutbox.persist.hasHydrated()) now();
}
