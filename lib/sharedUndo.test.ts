import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from './predict';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
const { offerBack } = await import('./sharedUndo');
const { useToast } = await import('./toast');

/** Stands for public.stock_change: never below 0, and notes what it could not give. */
function server(qty: number) {
  const s = {
    qty,
    short: 0,
    stockChange: (delta: number): Item => {
      s.short = Math.max(0, -delta - s.qty);
      s.qty = Math.max(0, s.qty + delta);
      return { id: 'a', name: 'a', icon: 'cube', unit: 'u', qty: s.qty, minQty: 1, leadDays: 7, createdAt: 1 };
    },
  };
  return s;
}
const take = async (s: ReturnType<typeof server>, delta: number, shortOf = async () => s.short) => {
  const after = s.stockChange(delta);
  await offerBack({ group: 'g', delta, after, shortOf, giveBack: (n) => void s.stockChange(n) });
};

beforeEach(() => useToast.getState().hide());

describe('undo on a shared stock', () => {
  it('offers nothing when the owner had just taken the last one', async () => {
    const s = server(0); // the screen still showed 1
    await take(s, -1);
    expect(useToast.getState().toast).toBeNull();
  });

  it('gives back what the server took', async () => {
    const s = server(2);
    await take(s, -5);
    useToast.getState().toast!.onUndo();
    expect(s.qty).toBe(2);
  });

  it('offers nothing when what was taken can’t be known', async () => {
    const s = server(1);
    await take(s, -1, async () => Promise.reject(new Error('offline')));
    expect(useToast.getState().toast).toBeNull();
  });
});
