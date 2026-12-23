import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { Checkin } from './checkin';
import { circlesIBelong, myCircle } from './circleApi';
import { myWords } from './circleRelationsApi';
import { requireConsent } from './consentStore';
import { giveUpAfter } from './giveUp';
import { usePushState } from './pushState';
import { supabase } from './supabase';

// "Tout va bien ?" and phones gone silent, online: the database decides everything
// (supabase/migrations/20270105000000_circle_reliable.sql). Without it, `ready` stays false and nothing shows.

/** Someone linked to me by a share. `mine`: I share with them, so they can be told if I need help. */
export type Linked = { id: string; name: string; mine: boolean };
type State = {
  me?: string;
  ready: boolean;
  list: Checkin[];
  people: Linked[];
  /** Whose questions and good news don't notify me. */
  muted: string[];
  /** Who else hears that I need help. */
  helpers: string[];
  /** Whose phones can't be notified; maybe mine. */
  silent: string[];
  /** Of those my call for help went to, who has no device that can be notified. */
  unreached: string[];
};
const EMPTY: State = { ready: false, list: [], people: [], muted: [], helpers: [], silent: [], unreached: [] };
export const useCheckins = create<State>(() => EMPTY);

const check = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

/** Reads it all again. Throws when out of reach; what was known stays. */
export async function loadCheckins(me: string) {
  if (useCheckins.getState().me !== me) useCheckins.setState({ ...EMPTY, me });
  const first = await supabase.from('checkins').select('id,kind,person_id,other_id,state,note,asked_at,arrived_at,answered_at').order('asked_at', { ascending: false }).limit(300);
  // A database that doesn't know it yet.
  if (first.error?.code === 'PGRST205' || first.error?.code === '42P01') return;
  const list = check(first) as Checkin[];
  const [shares, belong, mutes, helpers, silent, words, unreached] = await Promise.all([
    myCircle(me),
    circlesIBelong(me),
    supabase.from('checkin_mutes').select('other_id'),
    supabase.from('checkin_helpers').select('member_id'),
    supabase.rpc('circle_silent', {}, { get: true }),
    // The name I gave them, where I gave one.
    myWords(me).catch(() => null),
    list.some((c) => c.person_id === me && c.state === 'help') ? supabase.rpc('checkin_unreached', {}, { get: true }) : null,
  ]);
  const people = new Map<string, Linked>();
  for (const p of belong) people.set(p.owner_id, { id: p.owner_id, name: words?.[p.owner_id]?.nickname || p.name, mine: false });
  for (const p of shares) people.set(p.member_id, { id: p.member_id, name: words?.[p.member_id]?.nickname || p.name, mine: true });
  // Another account signed in meanwhile.
  if (useCheckins.getState().me !== me) return;
  useCheckins.setState({
    ready: true,
    list,
    people: [...people.values()],
    muted: (check(mutes) as { other_id: string }[]).map((m) => m.other_id),
    helpers: (check(helpers) as { member_id: string }[]).map((h) => h.member_id),
    silent: silent.error || !Array.isArray(silent.data) ? [] : (silent.data as string[]),
    unreached: Array.isArray(unreached?.data) ? (unreached.data as string[]) : [],
  });
  // On screen here: it did arrive on a phone.
  if (list.some((c) => c.kind === 'ask' && c.person_id === me && !c.arrived_at) && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
    await supabase.rpc('checkin_arrived').then(undefined, () => undefined);
  }
}

let users = 0;
let stop: (() => void) | undefined;

function watch(me: string) {
  const again = () => void loadCheckins(me).catch(() => undefined);
  let soon: ReturnType<typeof setTimeout> | undefined;
  const changed = () => {
    clearTimeout(soon);
    soon = setTimeout(again, 300);
  };
  const ch = supabase
    .channel(`checkins:${me}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'checkins', filter: `person_id=eq.${me}` }, changed)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'checkins', filter: `other_id=eq.${me}` }, changed)
    .subscribe();
  const seen = () => document.visibilityState === 'visible' && again();
  const told = (e: MessageEvent) => (e.data as { type?: string } | null)?.type === 'remeed-checkin' && again();
  const sw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', again);
  }
  sw?.addEventListener('message', told);
  // Notifications just turned on or off here: whether my phone can ring changed with it.
  const rings = usePushState.subscribe((now, before) => now.push !== before.push && before.push !== 'unknown' && again());
  again();
  return () => {
    clearTimeout(soon);
    rings();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('online', again);
    }
    sw?.removeEventListener('message', told);
    void supabase.removeChannel(ch);
  };
}

/** Kept up to date while a screen shows it. Several screens share one watch. */
export function useCheckinWatch(me: string | undefined) {
  useEffect(() => {
    if (!me) return;
    if (useCheckins.getState().me !== me) {
      stop?.();
      stop = undefined;
      useCheckins.setState({ ...EMPTY, me }, true);
    }
    users++;
    stop ??= watch(me);
    return () => {
      if (--users) return;
      stop?.();
      stop = undefined;
    };
  }, [me]);
}

/** The time, moving on by itself: "no answer yet" comes without a reload. */
export function useNow(every = 20_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

export const reloadCheckins = async () => {
  const { me } = useCheckins.getState();
  if (me) await loadCheckins(me).catch(() => undefined);
};

/** A question says nothing about anyone's health: it needs no consent. */
export async function askOk(person: string) {
  check(await supabase.rpc('checkin_ask', { p_person: person }));
  await reloadCheckins();
}

/** A network that hangs is a failure too: the person must know in time to call. */
const ANSWER_MS = 10_000;

/** 'gone': the question isn't there any more. Rests on my consent. */
export async function answerOk(id: string, state: 'ok' | 'help', note: string): Promise<'ok' | 'already' | 'gone'> {
  await requireConsent();
  const r = check(await supabase.rpc('checkin_answer', { p_id: id, p_state: state, p_note: note.trim() || null }).abortSignal(giveUpAfter(ANSWER_MS))) as 'ok' | 'already' | 'gone';
  await reloadCheckins();
  return r;
}

export async function tellOk(to: string[], note: string) {
  await requireConsent();
  check(await supabase.rpc('checkin_tell', { p_to: to, p_note: note.trim() || null }));
  await reloadCheckins();
}

export async function setMuted(me: string, other: string, on: boolean) {
  if (on) check(await supabase.from('checkin_mutes').insert({ user_id: me, other_id: other }));
  else check(await supabase.from('checkin_mutes').delete().eq('user_id', me).eq('other_id', other));
  await reloadCheckins();
}

export async function setHelper(me: string, member: string, on: boolean) {
  if (on) {
    await requireConsent();
    check(await supabase.from('checkin_helpers').insert({ owner_id: me, member_id: member }));
  } else check(await supabase.from('checkin_helpers').delete().eq('owner_id', me).eq('member_id', member));
  await reloadCheckins();
}
