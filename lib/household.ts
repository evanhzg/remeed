// A shared household stock, the pure parts: whose stock can be opened, a quantity shown at once
// while the server counts it, and who changed what. The rules that protect it are in
// supabase/migrations/20270101000000_household_stock.sql.

import type { Role, Scope } from './circle';
import { applyUse } from './consume';
import { dayKey } from './diabetes';
import type { Item } from './predict';

/** Someone who shares their stock with me. */
export type Host = { id: string; name: string; editor: boolean };

export const hostsOf = (circles: { owner_id: string; name: string; role: Role; scopes: Scope[] }[]): Host[] =>
  circles.filter((s) => s.scopes.includes('stock')).map((s) => ({ id: s.owner_id, name: s.name, editor: s.role === 'editor' }));

/** The side to show: the one remembered, while it is still shared; null = my own stock. */
export const sideOf = (saved: string | null, hosts: Host[]): Host | null => hosts.find((h) => h.id === saved) ?? null;

export const sharedItemPath = (owner: string, id: string) => `/item/${encodeURIComponent(id)}?owner=${owner}`;

/** Never under 0, like public.stock_change. */
export const changed = (item: Item, delta: number): Item => ({ ...item, qty: applyUse(Math.max(0, item.qty), -delta).qty });

export type Pending = { move: string; itemId: string; delta: number };

/** What the server last said, with the changes on their way to it. */
export const withPending = (items: Item[], pending: Pending[]): Item[] =>
  pending.length ? items.map((i) => pending.filter((p) => p.itemId === i.id).reduce((x, p) => changed(x, p.delta), i)) : items;

/** Which day something happened, seen from now. */
export function whenOf(at: number, now: number): 'today' | 'yesterday' | 'before' {
  const day = dayKey(new Date(at));
  const d = new Date(now);
  if (day === dayKey(d)) return 'today';
  d.setDate(d.getDate() - 1);
  return day === dayKey(d) ? 'yesterday' : 'before';
}
