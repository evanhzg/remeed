// Every change that can be taken back with one tap: it is made at once, and the
// toast (lib/toast.ts) offers to undo it. Screens call these, not the stores.

import { useCare } from './careStore';
import { tName } from './i18n';
import { useLists } from './listsStore';
import { useModes } from './modesStore';
import { belongsTo } from './reminders';
import { useReminders } from './remindersStore';
import { type MoveReason, useStore } from './store';
import { useToast } from './toast';
import { tun } from './undoText';

const SHOW_MS = 10_000;
const DAY = 86_400_000;

type Opts = { group?: string; amount?: number; extra?: { label: string; onPress: () => void } };

/** Says what was just done, with an "undo" for a few seconds. */
export function undoable(text: string | ((total: number) => string), undo: () => void, opts?: Opts) {
  useToast.getState().show({ text, action: tun.undo, onUndo: undo, ms: SHOW_MS, ...opts });
}

/** Puts back what was taken out of a list of records, without doubling what is there already. */
export const putBack = <T extends { id: string }>(now: T[], gone: T[]) => [...now, ...gone.filter((g) => !now.some((x) => x.id === g.id))];

/* ---------- Stock ---------- */

const qtyOf = (id: string) => useStore.getState().items.find((i) => i.id === id)?.qty ?? 0;

/** −1, +1, +10 or a new count. Quick taps on one item add up into one "undo". */
export function stepStock(id: string, delta: number, reason?: MoveReason) {
  const item = useStore.getState().items.find((i) => i.id === id);
  if (!item) return;
  const move = useStore.getState().bump(id, delta, reason);
  const amount = Math.round((qtyOf(id) - item.qty) * 1000) / 1000;
  // Nothing left to take: only worth saying if it follows taps that did (its line goes with theirs).
  if (!amount && useToast.getState().toast?.group !== `stock:${id}`) return;
  undoable((total) => tun.stock(tName(item.name), total, item.unit), () => useStore.getState().undoMoves([move]), { group: `stock:${id}`, amount });
}

/** The number counted on the shelf, said again even when it is the same. */
export function recountStock(id: string, qty: number) {
  const item = useStore.getState().items.find((i) => i.id === id);
  if (!item) return;
  const move = useStore.getState().recount(id, qty);
  undoable(tun.counted(tName(item.name), qty, item.unit), () => useStore.getState().undoMoves([move]));
}

/** "Changed" (or a new pen opened), now; the toast can say it was yesterday, or take it back. */
export function changeItem(id: string, opts?: { site?: string }) {
  const item = useStore.getState().items.find((i) => i.id === id);
  if (!item) return;
  const move = useStore.getState().markChanged(id, opts);
  undoable(tun.changed(tName(item.name)), () => useStore.getState().undoMoves([move]), {
    group: `stock:${id}`,
    amount: qtyOf(id) - item.qty,
    extra: { label: tun.yesterday, onPress: () => useStore.getState().redate(move, Date.now() - DAY) },
  });
}

/** An item, its history and the reminders that go with it. */
export function deleteItem(id: string) {
  const { items, moves, remove } = useStore.getState();
  const item = items.find((i) => i.id === id);
  if (!item) return;
  const history = moves.filter((m) => m.itemId === id);
  const reminders = useReminders.getState().reminders.filter((r) => belongsTo(r, id));
  remove(id);
  for (const r of reminders) useReminders.getState().remove(r.id);
  undoable(tun.deleted(tName(item.name)), () => {
    const s = useStore.getState();
    useStore.setState({ items: putBack(s.items, [item]), moves: putBack(s.moves, history).sort((a, b) => b.at - a.at) });
    useReminders.setState({ reminders: putBack(useReminders.getState().reminders, reminders) });
  });
}

/* ---------- Lists ---------- */

export function deleteEntry(id: string) {
  const entry = useLists.getState().entries.find((e) => e.id === id);
  if (!entry) return;
  useLists.getState().removeEntry(id);
  undoable(tun.deleted(entry.text), () => useLists.setState({ entries: putBack(useLists.getState().entries, [entry]) }));
}

export function clearTicked(listId: string) {
  const before = useLists.getState().entries;
  useLists.getState().clearDone(listId);
  const left = new Set(useLists.getState().entries.map((e) => e.id));
  const gone = before.filter((e) => !left.has(e.id));
  if (gone.length) undoable(tun.cleared(gone.length), () => useLists.setState({ entries: putBack(useLists.getState().entries, gone) }));
}

export function removeSub(listId: string, cat: string, name: string) {
  const { lists, entries } = useLists.getState();
  const cats = lists.find((l) => l.id === listId)?.cats;
  const had = new Set(entries.filter((e) => e.listId === listId && e.cat === cat && e.sub === name).map((e) => e.id));
  useLists.getState().removeSub(listId, cat, name);
  undoable(tun.deleted(name), () => {
    const now = Date.now();
    const s = useLists.getState();
    useLists.setState({
      lists: s.lists.map((l) => (l.id === listId ? { ...l, cats, updatedAt: now } : l)),
      entries: s.entries.map((e) => (had.has(e.id) ? { ...e, sub: name, updatedAt: now } : e)),
    });
  });
}

/* ---------- Trips, questionnaire results ---------- */

export function deleteTrip(id: string) {
  const trip = useModes.getState().modes?.trips.find((t) => t.id === id);
  if (!trip) return;
  useModes.getState().removeTrip(id);
  undoable(tun.trip, () => void useModes.getState().saveTrip(trip));
}

export function deleteResult(id: string) {
  const gone = useCare.getState().tracks.find((t) => t.id === id);
  if (!gone) return;
  useCare.getState().remove(id);
  undoable(tun.result, () => useCare.setState({ tracks: putBack(useCare.getState().tracks, [gone]).sort((a, b) => b.at.localeCompare(a.at)) }));
}
