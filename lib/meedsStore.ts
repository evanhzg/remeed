import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { getActor } from './actor';
import { useCare } from './careStore';
import { knownAnswer } from './consentStore';
import { saveExtra, saveLook, saveUnlocked, useDesign, useDesignStore } from './designStore';
import { useDays } from './daysStore';
import { useDiabetes } from './diabetesStore';
import { useGoals } from './goalsStore';
import { DEFAULT_LOOK, planActive } from './look';
import { type Account, allOpened, balance, canSpend, cleanAccount, cleanMeeds, type Color, earned, EMPTY_MEEDS, fold, history, keep, type Meeds, merge, unsent } from './meeds';
import { cleanOpened, isOpened, mergeOpened, type Opened, openPiece, type PieceKind } from './pieces';
import { useReminders } from './remindersStore';
import { useStore } from './store';
import { supabase } from './supabase';

type State = {
  /** The synced record settings/meeds (lib/meeds.ts). */
  meeds: Meeds;
  /** Pieces opened for good (lib/pieces.ts), the synced record settings/meeds-pieces: apart, so an older app that rewrites settings/meeds can't lose them. */
  pieces: Opened[];
  /** The account's own count, as last heard from the server. */
  account: Account | null;
  /** What has just been earned, for the small pop; `key` tells one from the next. */
  gain: { n: number; key: number } | null;
};

export const useMeeds = create<State>()(
  persist((): State => ({ meeds: EMPTY_MEEDS, pieces: [], account: null, gain: null }), {
    name: 'remeed-meeds',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ meeds: s.meeds, pieces: s.pieces, account: s.account }),
    merge: (saved, cur) => ({ ...cur, meeds: cleanMeeds((saved as Partial<State> | undefined)?.meeds), pieces: cleanOpened((saved as Partial<State> | undefined)?.pieces), account: cleanAccount((saved as Partial<State> | undefined)?.account) }),
  }),
);

/** Days closed by the person (settings/days, lib/daysStore.ts). Reopening one never takes its meeds back. */
export const closedDays = (): string[] => useDays.getState().days?.closed ?? [];

/** The account's record, put together with this device's. */
export function mergeMeeds(other: Meeds) {
  const meeds = merge(useMeeds.getState().meeds, other);
  if (JSON.stringify(meeds) !== JSON.stringify(useMeeds.getState().meeds)) useMeeds.setState({ meeds });
}

/** The account's pieces, put together with this device's. */
export function mergePieces(other: Opened[]) {
  const pieces = mergeOpened(useMeeds.getState().pieces, other);
  if (JSON.stringify(pieces) !== JSON.stringify(useMeeds.getState().pieces)) useMeeds.setState({ pieces });
}

/** What there is to spend. */
export const useBalance = (): number => useMeeds((s) => balance(s.meeds, s.pieces, s.account));
/** Is there something they could open? Only with the plan. */
export const useCanSpend = (): boolean => useMeeds((s) => canSpend(s.meeds, s.pieces, s.account)) && useDesign();
/** The pieces opened, here or on another device. */
export function useOpened(): Opened[] {
  const pieces = useMeeds((s) => s.pieces);
  const account = useMeeds((s) => s.account);
  return useMemo(() => allOpened(pieces, account), [pieces, account]);
}

/* ---------- The account's count (supabase/migrations/20270107000000_meeds.sql) ---------- */

const planOn = () => planActive(useDesignStore.getState().plan, Date.now());
/** The database doesn't have it yet: the device counts alone, as before. */
const missing = (e: { code?: string }) => e.code === 'PGRST202';

function hear(user: string, data: unknown) {
  const account = cleanAccount(data, user);
  if (account && JSON.stringify(account) !== JSON.stringify(useMeeds.getState().account)) useMeeds.setState({ account });
}

const EVERY_MS = 15 * 60_000;
let asked = 0;
let who: { user: string; stored: boolean } | null = null;

/** Tells the server what these days brought, and hears the account's count. `stored`: the person agreed to online storage; without it no day leaves the device. */
export async function syncMeeds(user: string, stored: boolean, force = false): Promise<void> {
  who = { user, stored };
  if (!planOn()) return;
  const { meeds, account } = useMeeds.getState();
  const had = account?.user === user ? account : null;
  // Asked again here: consent may have been taken back since the sync that said yes.
  const days = stored && knownAnswer(user) === 'yes' ? unsent(meeds, had, Date.now()) : {};
  if (!force && had && !Object.keys(days).length && Date.now() - asked < EVERY_MS) return;
  const { data, error } = await supabase.rpc('meeds_sync', { p_days: days });
  if (error) return;
  asked = Date.now();
  hear(user, data);
  // Opened here before the account kept them, or by an older version of the app since.
  const now = useMeeds.getState();
  if (now.account?.user !== user) return;
  for (const o of now.pieces) {
    if (isOpened(now.account.opened, o.id)) continue;
    const r = await supabase.rpc('meeds_open', { p_piece: o.id });
    if (!r.error) hear(user, r.data);
  }
}
/** On the meeds page: what another device or a gift brought shows at once. */
export const refreshMeeds = () => (who ? syncMeeds(who.user, who.stored, true).catch(() => undefined) : Promise.resolve());

/** Opens a piece for good on the account, and puts it on. 'few': not enough meeds; 'offline': the server didn't answer. */
export async function openPieceNow(kind: PieceKind, id: string): Promise<'ok' | 'few' | 'offline'> {
  const { meeds, pieces, account } = useMeeds.getState();
  const next = openPiece(allOpened(pieces, account), kind, id, balance(meeds, pieces, account), Date.now());
  if (!next) return 'few';
  const user = (await supabase.auth.getSession()).data.session?.user.id;
  if (!user) return 'offline';
  // What was just earned first, or the account might fall short of it.
  await syncMeeds(user, who?.user === user && who.stored).catch(() => undefined);
  const { data, error } = await supabase.rpc('meeds_open', { p_piece: id });
  if (error?.message === 'not_enough') {
    void refreshMeeds();
    return 'few';
  }
  if (error && !missing(error)) return 'offline';
  if (!error) hear(user, data);
  useMeeds.setState({ pieces: mergeOpened(useMeeds.getState().pieces, next.filter((o) => o.id === id)) });
  wear(kind, id);
  return 'ok';
}

/** Puts an opened piece on, or away (null). */
export function wear(kind: PieceKind, id: string | null) {
  const { pieces, account } = useMeeds.getState();
  if (id !== null && !isOpened(allOpened(pieces, account), id)) return;
  // Onto what is stored, so what another version wrote stays.
  void saveExtra({ ...useDesignStore.getState().extra, [kind]: id });
}

/** Puts an open colour set on, keeping the chosen titles, corners and background. */
export function putOn(colors: Color) {
  void saveLook({ ...(useDesignStore.getState().look ?? DEFAULT_LOOK), colors });
}

/** The colour sets open now, handed to the look (lib/look.ts). */
const publish = () => {
  const { meeds } = useMeeds.getState();
  const unlocked = meeds.spent.filter((s) => Date.parse(s.until) > Date.now()).map((s) => ({ colors: s.what, until: s.until }));
  if (JSON.stringify(unlocked) !== JSON.stringify(useDesignStore.getState().unlocked ?? [])) void saveUnlocked(unlocked);
};

/** What happened just now is celebrated (with the plan); what arrives from the past is only counted. */
const FRESH_MS = 2 * 60_000;
const sources = [useReminders, useStore, useDiabetes, useGoals, useCare, useDays] as const;
let pops = 0;
let first = true;

function absorb() {
  if (![...sources, useMeeds].every((s) => s.persist.hasHydrated())) return;
  publish();
  const now = Date.now();
  const before = useMeeds.getState().meeds;
  const events = history({
    reminders: useReminders.getState().reminders,
    moves: useStore.getState().moves,
    entries: useDiabetes.getState().entries,
    steps: useGoals.getState().steps,
    tracks: useCare.getState().tracks,
    closed: closedDays(),
    actor: getActor(),
    now,
  });
  const meeds = fold(keep(before, events), now);
  const quiet = first;
  first = false;
  if (meeds === before) return;
  const recent = events.filter((e) => !before.kept[e.key] && e.at !== undefined && now - e.at < FRESH_MS);
  const n = recent.length && !quiet && planOn() ? earned(keep(before, recent)) - earned(before) : 0;
  useMeeds.setState({ meeds, ...(n > 0 ? { gain: { n, key: ++pops } } : {}) });
}

/** Counts what gets done, from the launch on. Returns a stop function. */
export function startMeeds(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A tap changes several stores: counted once they have all settled.
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(absorb, 150);
  };
  const offs = sources.map((s) => s.subscribe(soon));
  offs.push(
    useMeeds.subscribe((now, was) => {
      if (now.meeds !== was.meeds && useMeeds.persist.hasHydrated()) publish();
    }),
  );
  offs.push(...[...sources, useMeeds].map((s) => s.persist.onFinishHydration(soon)));
  soon();
  return () => {
    clearTimeout(timer);
    offs.forEach((f) => f());
  };
}
