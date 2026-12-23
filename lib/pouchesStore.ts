import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { tName } from './i18n';
import { nextSite, sitesFor, typeOf } from './itemTypes';
import { cleanPouches, followPouch, isReplaced, lineKey, type Moved, planReminders, type Pouch, pouchPreset, putBack, shift, shownPouches, takeOne } from './pouches';
import { tpo } from './pouchesText';
import type { Item } from './predict';
import type { Reminder } from './reminders';
import { useReminders } from './remindersStore';
import { useStore } from './store';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export type PouchDraft = Pick<Pouch, 'name' | 'icon' | 'lines'> & { id?: string; remind?: string | null };
type Undo = { undo: () => void };

type State = {
  /** Null until the first one is made: nothing to sync before that. */
  pouches: Pouch[] | null;
  save: (d: PouchDraft) => string;
  setRemind: (id: string, remind: string | null) => void;
  /** Deletes the pouch: what it held is simply at home again. */
  remove: (id: string) => Undo | null;
  /** One used: one less in the pouch and, when it comes from the stock, in the stock. Null when there is none. */
  use: (id: string, key: string) => (Undo & { kind: 'used' | 'changed' | 'free' }) | null;
  /** One taken out and put away at home. */
  takeOut: (id: string, key: string) => Undo | null;
  /** Fills these lines (all by default) with what is at home. */
  putBack: (id: string, keys?: string[]) => (Undo & { moved: Moved[]; short: Moved[] }) | null;
};

/** The reminders of the pouches, brought in line after a change made here. The only place that does it. */
function setReminders(gone: string[] = []) {
  const { reminders } = useReminders.getState();
  const next = planReminders(reminders, usePouches.getState().pouches ?? [], useStore.getState().items, Date.now(), tpo.reminder, gone);
  if (next !== reminders) useReminders.setState({ reminders: next });
}

/** An undo gives back the very reminder that was there, with its "later", rather than a new one. */
const reminderOf = (id: string) => useReminders.getState().reminders.find((r) => r.preset === pouchPreset(id));
function giveReminder(id: string, had: Reminder | undefined) {
  if (had && !reminderOf(id)) useReminders.setState({ reminders: [...useReminders.getState().reminders, had] });
}

/** Put on or opened, as on the item's page; the undo gives back its last change too. */
function changeItem(item: Item): () => void {
  const at = Date.now();
  useStore.getState().markChanged(item.id, { at, site: nextSite(item.details?.sites, sitesFor(typeOf(item))) });
  const { items, moves } = useStore.getState();
  const move = moves[0].id;
  const took = item.qty - (items.find((i) => i.id === item.id)?.qty ?? 0);
  return () => {
    const s = useStore.getState();
    if (!s.moves.some((m) => m.id === move)) return;
    // It gives back a whole one: less when there was less to take.
    s.undoMoves([move]);
    const now = useStore.getState().items.find((i) => i.id === item.id);
    if (!now) return;
    s.update(item.id, {
      ...(took < 1 ? { qty: Math.max(0, Math.round((now.qty - 1 + took) * 1000) / 1000) } : {}),
      // Changed again since: that one stays.
      ...(now.lastChangedAt === at ? { lastChangedAt: item.lastChangedAt, details: { ...now.details, openedAt: item.details?.openedAt, sites: item.details?.sites } } : {}),
    });
  };
}

/** Pouches: synced as settings/pouches (lib/sync.ts). */
export const usePouches = create<State>()(
  persist(
    (set, get) => {
      const list = () => get().pouches ?? [];
      const write = (pouches: Pouch[], gone?: string[]) => {
        set({ pouches: cleanPouches(pouches) ?? [] });
        setReminders(gone);
      };
      const back = (id: string, by: { key: string; n: number }[], had?: Reminder) => {
        giveReminder(id, had);
        write(shift(list(), id, by, Date.now()));
      };
      return {
        pouches: null,
        save: ({ id = uid(), ...d }) => {
          const now = Date.now();
          const before = list().find((p) => p.id === id);
          const next: Pouch = { createdAt: now, ...before, ...d, id, updatedAt: now };
          set({ pouches: cleanPouches(before ? list().map((p) => (p.id === id ? next : p)) : [...list(), next]) ?? [] });
          const after = list().find((p) => p.id === id);
          if (before && after) {
            const { reminders } = useReminders.getState();
            const moved = followPouch(reminders, before, after, now, tpo.reminder);
            if (moved !== reminders) useReminders.setState({ reminders: moved });
          }
          setReminders();
          return id;
        },
        setRemind: (id, remind) => {
          const p = list().find((x) => x.id === id);
          if (p) get().save({ ...p, remind });
        },
        remove: (id) => {
          const at = list().findIndex((p) => p.id === id);
          if (at < 0) return null;
          const gone = list()[at];
          const had = reminderOf(id);
          write(list().filter((p) => p.id !== id), [id]);
          return {
            undo: () => {
              if (list().some((p) => p.id === id)) return;
              giveReminder(id, had);
              write([...list().slice(0, at), gone, ...list().slice(at)]);
            },
          };
        },
        use: (id, key) => {
          // Before the stock is read from the disk, every item would look deleted.
          if (!useStore.persist.hasHydrated()) return null;
          const { items } = useStore.getState();
          const next = takeOne(list(), items, id, key, Date.now());
          if (!next) return null;
          const line = list().find((p) => p.id === id)!.lines.find((l) => lineKey(l) === key)!;
          const item = items.find((i) => i.id === line.itemId);
          let undoStock = () => {};
          if (item && isReplaced(item)) undoStock = changeItem(item);
          else if (item) {
            const move = useStore.getState().consume({ itemId: item.id, uses: 1 });
            undoStock = () => void (move && useStore.getState().unconsume({ id: move.id }));
          }
          write(next);
          return {
            kind: !item ? 'free' : isReplaced(item) ? 'changed' : 'used',
            undo: () => {
              undoStock();
              back(id, [{ key, n: 1 }]);
            },
          };
        },
        takeOut: (id, key) => {
          const next = useStore.persist.hasHydrated() ? takeOne(list(), useStore.getState().items, id, key, Date.now()) : null;
          if (!next) return null;
          write(next);
          return { undo: () => back(id, [{ key, n: 1 }]) };
        },
        putBack: (id, keys) => {
          if (!useStore.persist.hasHydrated()) return null;
          const { pouches, moved, short } = putBack(list(), useStore.getState().items, id, Date.now(), keys);
          if (!moved.length) return null;
          const had = reminderOf(id);
          write(pouches);
          return { moved, short: short.map((x) => ({ ...x, name: tName(x.name) })), undo: () => back(id, moved.map((m) => ({ key: m.key, n: -m.n })), had) };
        },
      };
    },
    {
      name: 'remeed-pouches',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ pouches: s.pouches }),
      merge: (saved, cur) => ({ ...cur, pouches: cleanPouches((saved as { pouches?: unknown } | undefined)?.pouches) }),
    },
  ),
);

const NONE: Pouch[] = [];

/** The pouches as they can be with this stock, and the stock. Null until both are read from the disk. */
export function useShownPouches(): { pouches: Pouch[]; items: Item[] } | null {
  const loaded = () => !!usePouches.persist?.hasHydrated() && !!useStore.persist?.hasHydrated();
  const [ready, setReady] = useState(loaded);
  useEffect(() => {
    const look = () => setReady(loaded());
    look();
    const offs = [usePouches.persist.onFinishHydration(look), useStore.persist.onFinishHydration(look)];
    return () => offs.forEach((f) => f());
  }, []);
  const saved = usePouches((s) => s.pouches) ?? NONE;
  const items = useStore((s) => s.items);
  return useMemo(() => (ready ? { pouches: shownPouches(saved, items), items } : null), [ready, saved, items]);
}
