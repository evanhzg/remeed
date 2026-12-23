import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { getActor } from './actor';
import { useCare } from './careStore';
import { saveExtra, saveLook, saveUnlocked, useDesignStore } from './designStore';
import { useDays } from './daysStore';
import { useDiabetes } from './diabetesStore';
import { useGoals } from './goalsStore';
import { DEFAULT_LOOK } from './look';
import { balance, cleanMeeds, type Color, earned, EMPTY_MEEDS, fold, history, keep, type Meeds, merge, unlock } from './meeds';
import { cleanOpened, isOpened, mergeOpened, type Opened, openPiece, type PieceKind } from './pieces';
import { useReminders } from './remindersStore';
import { useStore } from './store';

type State = {
  /** The synced record settings/meeds (lib/meeds.ts). */
  meeds: Meeds;
  /** Pieces opened for good (lib/pieces.ts), the synced record settings/meeds-pieces: apart, so an older app that rewrites settings/meeds can't lose them. */
  pieces: Opened[];
  /** What has just been earned, for the small pop; `key` tells one from the next. */
  gain: { n: number; key: number } | null;
};

export const useMeeds = create<State>()(
  persist((): State => ({ meeds: EMPTY_MEEDS, pieces: [], gain: null }), {
    name: 'remeed-meeds',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ meeds: s.meeds, pieces: s.pieces }),
    merge: (saved, cur) => ({ ...cur, meeds: cleanMeeds((saved as Partial<State> | undefined)?.meeds), pieces: cleanOpened((saved as Partial<State> | undefined)?.pieces) }),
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
export const useBalance = (): number => useMeeds((s) => balance(s.meeds, s.pieces));

/** Opens a piece for good and puts it on. False when it couldn't be. */
export function openPieceNow(kind: PieceKind, id: string): boolean {
  const { meeds, pieces } = useMeeds.getState();
  const next = openPiece(pieces, kind, id, balance(meeds, pieces), Date.now());
  if (!next) return false;
  useMeeds.setState({ pieces: next });
  wear(kind, id);
  return true;
}

/** Puts an opened piece on, or away (null). */
export function wear(kind: PieceKind, id: string | null) {
  if (id !== null && !isOpened(useMeeds.getState().pieces, id)) return;
  // Onto what is stored, so what another version wrote stays.
  void saveExtra({ ...useDesignStore.getState().extra, [kind]: id });
}

/** Opens a colour set for 30 days and puts it on. False when it couldn't be. */
export function openLook(what: Color): boolean {
  const next = unlock(useMeeds.getState().meeds, what, Date.now(), useMeeds.getState().pieces);
  if (!next) return false;
  useMeeds.setState({ meeds: next });
  putOn(what);
  return true;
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

/** What happened just now is celebrated; what arrives from the past is only counted. */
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
  const n = recent.length && !quiet ? earned(keep(before, recent)) - earned(before) : 0;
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
