// Taking a stock move back, or moving a change to another time. Pure.

import { pushSite } from './itemTypes';
import type { Item } from './predict';
import type { Move } from './store';

/** What a change replaced on its item. */
export type Replaced = { countedAt?: number; coveredTo?: number; lastChangedAt?: number; openedAt?: number; sites?: string[]; site?: string };

const DATES = ['lastChangedAt', 'openedAt', 'countedAt', 'coveredTo'] as const;
type Stock = { items: Item[]; moves: Move[] };

/**
 * The change `move` now stands for time `at` (undefined: it never happened): the item follows if
 * it was its latest, otherwise the change made after it does.
 */
function retime({ items, moves }: Stock, move: Move, at: number | undefined): Stock {
  // Changes recorded before `was` existed can be re-dated, not undone to an earlier date.
  if (!move.was && (at === undefined || move.reason !== 'change')) return { items, moves };
  const was = move.was ?? {};
  let item = items.find((i) => i.id === move.itemId);
  if (!item) return { items, moves };
  for (const k of DATES) {
    const now = k === 'openedAt' ? item.details?.openedAt : item[k];
    const next = at ?? was[k];
    if (now === move.at) item = k === 'openedAt' ? { ...item, details: { ...item.details, openedAt: next } } : { ...item, [k]: next };
    else moves = moves.map((m) => (m.id !== move.id && m.itemId === move.itemId && m.was?.[k] === move.at ? { ...m, was: { ...m.was, [k]: next } } : m));
  }
  // The site comes off only while it is still the last one noted.
  if (at === undefined && item.details?.sites && JSON.stringify(item.details.sites) === JSON.stringify(pushSite(was.sites, was.site))) item = { ...item, details: { ...item.details, sites: was.sites } };
  const done = item;
  return { items: items.map((i) => (i.id === done.id ? done : i)), moves };
}

/** Deletes these moves and puts back what each took or added. */
export function dropChanges(items: Item[], moves: Move[], ids: string[]): Stock {
  let state: Stock = { items, moves };
  // Newest first (the order they are kept in), so that each change finds what it left.
  for (const id of moves.filter((m) => ids.includes(m.id)).sort((a, b) => b.at - a.at).map((m) => m.id)) {
    const move = state.moves.find((m) => m.id === id)!;
    const back = -(move.delta + (move.short ?? 0));
    state = retime({ items: state.items.map((i) => (i.id === move.itemId ? { ...i, qty: Math.max(0, Math.round((i.qty + back) * 1000) / 1000) } : i)), moves: state.moves }, move, undefined);
    state = { items: state.items, moves: state.moves.filter((m) => m.id !== id) };
  }
  return state;
}

export function redateChange(items: Item[], moves: Move[], id: string, at: number): Stock {
  const move = moves.find((m) => m.id === id);
  if (!move || move.reason !== 'change') return { items, moves };
  // It stays between the changes made before and after it.
  const order = moves.filter((m) => m.itemId === move.itemId && m.reason === 'change').sort((a, b) => a.at - b.at);
  const i = order.findIndex((m) => m.id === id);
  at = Math.max((order[i - 1]?.at ?? -Infinity) + 1, Math.min(at, (order[i + 1]?.at ?? Infinity) - 1));
  const next = retime({ items, moves }, move, at);
  return { items: next.items, moves: next.moves.map((m) => (m.id === id ? { ...m, at } : m)).sort((a, b) => b.at - a.at) };
}
