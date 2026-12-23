import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { createJSONStorage, persist } from 'zustand/middleware';
import { followDisk } from './tabs';

function device() {
  const m = new Map<string, string>();
  let full = false;
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('full');
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
    fill: () => (full = true),
  };
}
type S = { list: string[]; done: boolean };
const tab = (disk: ReturnType<typeof device>, erased = vi.fn()) => {
  const store = createStore<S>()(persist((): S => ({ list: ['a'], done: false }), { name: 'x', storage: createJSONStorage(() => disk) }));
  return { store, erased, ...followDisk([store as never], [], disk, erased) };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('two tabs on one device', () => {
  it('a tab left behind takes the other one’s changes before anything else', async () => {
    const disk = device();
    const a = tab(disk);
    const b = tab(disk);
    a.store.setState({ list: ['a', 'b'], done: true });
    await tick();
    expect(b.store.getState().done).toBe(false);
    await b.catchUp();
    expect(b.store.getState()).toEqual({ list: ['a', 'b'], done: true });
    // Then b's own change keeps a's.
    b.store.setState({ list: ['a', 'b', 'c'] });
    await tick();
    await a.catchUp();
    expect(a.store.getState()).toEqual({ list: ['a', 'b', 'c'], done: true });
  });
  it('a change the device refused to save stays in memory', async () => {
    const disk = device();
    const a = tab(disk);
    a.store.setState({ done: true });
    await tick();
    disk.fill();
    try {
      a.store.setState({ list: ['kept'] });
    } catch {
      // as a full device does
    }
    await tick();
    await a.catchUp();
    expect(a.store.getState().list).toEqual(['kept']);
  });
  it('data erased in another tab is not brought back', async () => {
    const disk = device();
    const a = tab(disk);
    a.store.setState({ done: true });
    await tick();
    disk.removeItem('x');
    await a.catchUp();
    expect(a.erased).toHaveBeenCalledOnce();
  });
});
