import { describe, expect, it } from 'vitest';
import { changed, hostsOf, sharedItemPath, sideOf, whenOf, withPending } from './household';
import { moveLine } from './householdText';
import type { Item } from './predict';

const item = (p: Partial<Item> = {}): Item => ({ id: 'i', name: 'Bandelettes', icon: 'cube', unit: 'u', qty: 3, minQty: 1, leadDays: 7, createdAt: 1, ...p });
const NOW = new Date(2026, 11, 23, 12).getTime();

describe('whose stock', () => {
  const circles = [
    { owner_id: 'a', name: 'Ana', role: 'editor' as const, scopes: ['stock' as const, 'lists' as const] },
    { owner_id: 'b', name: 'Bob', role: 'viewer' as const, scopes: ['stock' as const] },
    { owner_id: 'c', name: 'Cléo', role: 'editor' as const, scopes: ['reminders' as const] },
  ];
  it('offers only the people who share their stock', () => {
    expect(hostsOf(circles)).toEqual([{ id: 'a', name: 'Ana', editor: true }, { id: 'b', name: 'Bob', editor: false }]);
  });
  it('goes back to my own stock once a share ends', () => {
    const hosts = hostsOf(circles);
    expect(sideOf('b', hosts)?.name).toBe('Bob');
    expect(sideOf('c', hosts)).toBeNull();
    expect(sideOf(null, hosts)).toBeNull();
  });
  it('opens an item on the shared side', () => {
    expect(sharedItemPath('a', 'i 1')).toBe('/item/i%201?owner=a');
  });
});

describe('quantities shown while they are sent', () => {
  it('counts like the server: never under 0, no rounding dust', () => {
    expect(changed(item(), -5).qty).toBe(0);
    expect(changed(item({ qty: 0.3 }), -0.1).qty).toBe(0.2);
    expect(changed(item(), 30).qty).toBe(33);
  });
  it('adds what is on its way to the last answer', () => {
    const items = [item(), item({ id: 'j', qty: 1 })];
    const out = withPending(items, [{ move: '1', itemId: 'i', delta: -5 }, { move: '2', itemId: 'i', delta: 2 }]);
    expect(out.map((i) => i.qty)).toEqual([2, 1]);
    expect(withPending(items, [])).toBe(items);
  });
});

describe('who did what', () => {
  it('says the day as people do', () => {
    expect(whenOf(NOW - 3_600_000, NOW)).toBe('today');
    expect(whenOf(new Date(2026, 11, 22, 23, 59).getTime(), NOW)).toBe('yesterday');
    expect(whenOf(new Date(2026, 11, 21, 23, 59).getTime(), NOW)).toBe('before');
  });
  it('reads like a sentence', () => {
    const at = new Date(2026, 11, 22, 9).getTime();
    const line = moveLine('Ana', { delta: 50, boxes: 1, at }, item({ box: { size: 50, label: 'Étui' } }), NOW);
    expect(line).toMatch(/^Ana, \+1 étui, (hier|yesterday)$/);
    expect(moveLine('Ana', { delta: -2, at }, item(), NOW)).toMatch(/^Ana, −2, /);
  });
  it('says the year of a line from another year', () => {
    expect(moveLine('Ana', { delta: -1, at: new Date(2024, 2, 12).getTime() }, item(), NOW)).toContain('2024');
    expect(moveLine('Ana', { delta: -1, at: new Date(2026, 2, 12).getTime() }, item(), NOW)).not.toContain('2026');
  });
});
