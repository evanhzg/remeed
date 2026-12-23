import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from './predict';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
const { useStore } = await import('./store');
const { useReminders } = await import('./remindersStore');
const { usePouches } = await import('./pouchesStore');

const item = (id: string, qty: number, extra: Partial<Item> = {}): Item => ({ id, name: id, icon: 'cube', unit: 'u', qty, minQty: 1, leadDays: 7, createdAt: 1, type: 'supply', ...extra });
const qty = (id: string) => useStore.getState().items.find((i) => i.id === id)?.qty;
const have = () => usePouches.getState().pouches?.[0]?.lines.map((l) => l.have);
const reminders = () => useReminders.getState().reminders;
const lines = [{ itemId: 'strip', name: 'strip', want: 2, have: 2 }];

beforeEach(async () => {
  await useStore.persist.rehydrate();
  useStore.setState({ items: [item('strip', 9)], moves: [] });
  useReminders.setState({ reminders: [] });
  usePouches.setState({ pouches: null });
});

describe('a pouch', () => {
  it('uses one from the pouch and the stock, and gives both back', () => {
    const id = usePouches.getState().save({ name: 'Sac', lines });
    expect(reminders()).toEqual([]);
    const done = usePouches.getState().use(id, 'item:strip')!;
    expect([qty('strip'), have(), done.kind]).toEqual([8, [1], 'used']);
    expect(useStore.getState().moves).toMatchObject([{ itemId: 'strip', delta: -1, reason: 'use' }]);
    expect(reminders()).toMatchObject([{ preset: `pouch:${id}` }]);
    done.undo();
    expect([qty('strip'), have(), useStore.getState().moves, reminders()]).toEqual([9, [2], [], []]);
  });

  it('puts back without touching the stock; its undo gives back the same reminder', () => {
    const id = usePouches.getState().save({ name: 'Sac', lines });
    usePouches.getState().use(id, 'item:strip');
    const [had] = reminders();
    const later = { ...had, later: { day: '2027-01-12' } };
    useReminders.setState({ reminders: [later] });
    const done = usePouches.getState().putBack(id)!;
    expect([qty('strip'), have(), reminders(), done.short]).toEqual([8, [2], [], []]);
    done.undo();
    expect([qty('strip'), have(), reminders()]).toEqual([8, [1], [later]]);
  });

  it('puts one away at home: the stock is the same', () => {
    const id = usePouches.getState().save({ name: 'Sac', lines });
    usePouches.getState().takeOut(id, 'item:strip');
    expect([qty('strip'), have(), useStore.getState().moves]).toEqual([9, [1], []]);
  });

  it('puts on what is replaced, and the undo gives back its last change', () => {
    const site = item('strip', 9, { type: 'pumpSite', changeEveryDays: 3, lastChangedAt: 5, details: { model: 'Quick-set', sites: ['bellyL'] } });
    useStore.setState({ items: [site], moves: [] });
    const id = usePouches.getState().save({ name: 'Sac', lines });
    const done = usePouches.getState().use(id, 'item:strip')!;
    const now = useStore.getState().items[0];
    expect([now.qty, have(), done.kind, now.details?.sites?.length]).toEqual([8, [1], 'changed', 2]);
    expect(now.lastChangedAt).toBeGreaterThan(5);
    done.undo();
    expect(JSON.parse(JSON.stringify(useStore.getState().items[0]))).toEqual(JSON.parse(JSON.stringify(site)));
    expect([have(), useStore.getState().moves]).toEqual([[2], []]);
  });

  it('takes nothing when the stock has none left, and counts a deleted item here only', () => {
    const id = usePouches.getState().save({ name: 'Sac', lines });
    useStore.setState({ items: [item('strip', 0)] });
    expect(usePouches.getState().use(id, 'item:strip')).toBeNull();
    useStore.setState({ items: [] });
    expect(usePouches.getState().use(id, 'item:strip')?.kind).toBe('free');
    expect([have(), useStore.getState().moves]).toEqual([[1], []]);
  });

  it('goes with its reminder, and both come back', () => {
    const id = usePouches.getState().save({ name: 'Sac', lines: [{ ...lines[0], have: 0 }] });
    const was = reminders();
    expect(was).toHaveLength(1);
    const gone = usePouches.getState().remove(id)!;
    expect([usePouches.getState().pouches, reminders()]).toEqual([[], []]);
    gone.undo();
    expect([have(), reminders()]).toEqual([[0], was]);
    usePouches.getState().setRemind(id, null);
    expect(reminders()).toEqual([]);
  });
});
