import { describe, expect, it } from 'vitest';
import { applyToList, type Base, hash, type Known, type LocalMap, mergeItem, planItems, planPull, planPush, type Row, settleItems, stable } from './syncCore';

const NOW = '2026-12-15T10:00:00.000Z';
const row = (p: Partial<Row>): Row => ({ store: 'entry', id: 'e1', data: { v: 1 }, deleted: false, updated_at: NOW, ...p });

describe('hash', () => {
  it('ignores key order and undefined fields', () => {
    expect(stable({ b: 1, a: { d: [1, 2], c: undefined } })).toBe('{"a":{"d":[1,2]},"b":1}');
    expect(hash({ a: 1, b: 2 })).toBe(hash({ b: 2, a: 1, c: undefined }));
    expect(hash({ a: 1 })).not.toBe(hash({ a: 2 }));
  });
});

describe('first sync', () => {
  it('pushes everything a phone already has', () => {
    const local = { 'entry/e1': { v: 1 }, 'item/i1': { n: 'CGM' } };
    const { rows, known } = planPush(local, {}, NOW);
    expect(rows.map((r) => `${r.store}/${r.id}`).sort()).toEqual(['entry/e1', 'item/i1']);
    expect(Object.keys(known)).toHaveLength(2);
  });

  it('pulls everything onto an empty device', () => {
    const { changes, known } = planPull({}, {}, [row({}), row({ store: 'item', id: 'i1', data: { n: 'CGM' } })]);
    expect(changes).toHaveLength(2);
    expect(planPush({ 'entry/e1': { v: 1 }, 'item/i1': { n: 'CGM' } }, known, NOW).rows).toHaveLength(0);
  });

  it('matches identical records on both sides without a change', () => {
    const { changes, known } = planPull({ 'entry/e1': { v: 1 } }, {}, [row({})]);
    expect(changes).toHaveLength(0);
    expect(planPush({ 'entry/e1': { v: 1 } }, known, NOW).rows).toHaveLength(0);
  });
});

describe('pull', () => {
  const known: Known = { 'entry/e1': hash({ v: 1 }) };

  it('applies a remote edit when the phone did not change the record', () => {
    expect(planPull({ 'entry/e1': { v: 1 } }, known, [row({ data: { v: 2 } })]).changes).toEqual([{ store: 'entry', id: 'e1', value: { v: 2 } }]);
  });

  it('applies a remote deletion', () => {
    const r = planPull({ 'entry/e1': { v: 1 } }, known, [row({ deleted: true, data: null })]);
    expect(r.changes).toEqual([{ store: 'entry', id: 'e1', value: undefined }]);
    expect(r.known).toEqual({});
  });

  it('keeps a local edit that is not pushed yet, then pushes it', () => {
    const local = { 'entry/e1': { v: 3 } };
    const pulled = planPull(local, known, [row({ data: { v: 2 } })]);
    expect(pulled.changes).toHaveLength(0);
    expect(planPush(local, pulled.known, NOW).rows).toEqual([row({ data: { v: 3 } })]);
  });

  it('keeps a local deletion that is not pushed yet', () => {
    const pulled = planPull({}, known, [row({ data: { v: 2 } })]);
    expect(pulled.changes).toHaveLength(0);
    expect(planPush({}, pulled.known, NOW).rows).toEqual([row({ data: null, deleted: true })]);
  });

  it("takes the account's settings on a device's first sync, over local defaults", () => {
    const local = { 'settings/bolus': { enabled: false } };
    const r = planPull(local, {}, [row({ store: 'settings', id: 'bolus', data: { enabled: true, icr: 10 } })]);
    expect(r.changes).toEqual([{ store: 'settings', id: 'bolus', value: { enabled: true, icr: 10 } }]);
    expect(planPush({ 'settings/bolus': { enabled: true, icr: 10 } }, r.known, NOW).rows).toHaveLength(0);
  });

  it('keeps a local settings change once the setting has synced', () => {
    const known: Known = { 'settings/bolus': hash({ enabled: false }) };
    const r = planPull({ 'settings/bolus': { enabled: true } }, known, [row({ store: 'settings', id: 'bolus', data: { enabled: false, icr: 9 } })]);
    expect(r.changes).toHaveLength(0);
  });

  it('ignores its own pushes coming back', () => {
    expect(planPull({ 'entry/e1': { v: 1 } }, known, [row({})]).changes).toHaveLength(0);
  });

  it('ignores a tombstone for a record it never had', () => {
    const r = planPull({}, {}, [row({ deleted: true, data: null })]);
    expect(r.changes).toHaveLength(0);
    expect(r.known).toEqual({});
  });
});

describe('push', () => {
  it('sends only what changed, and deletions as tombstones', () => {
    const known: Known = { 'entry/a': hash({ v: 1 }), 'entry/b': hash({ v: 1 }), 'entry/c': hash({ v: 1 }) };
    const { rows, known: next } = planPush({ 'entry/a': { v: 1 }, 'entry/b': { v: 2 }, 'entry/d': { v: 1 } }, known, NOW);
    expect(rows.map((r) => `${r.id}:${r.deleted}`).sort()).toEqual(['b:false', 'c:true', 'd:false']);
    expect(Object.keys(next).sort()).toEqual(['entry/a', 'entry/b', 'entry/d']);
  });

  it('never deletes settings', () => {
    expect(planPush({}, { 'settings/diabetes': 'x' }, NOW).rows).toHaveLength(0);
  });
});

describe('a stock item changed by the host and by someone else', () => {
  type It = { id: string; qty: number; minQty?: number; name?: string; private?: boolean };
  const it0: It = { id: 'i', qty: 10, minQty: 2, name: 'Bandelettes' };
  const T = (s: number) => new Date(Date.parse(NOW) + s * 1000).toISOString();

  /** The database, as public.stock_push and public.stock_change treat one item. */
  function world(start: It) {
    let row: Row = { store: 'item', id: 'i', data: start, deleted: false, updated_at: T(0) };
    return {
      get: () => row,
      member: (delta: number, at: number) => (row = { ...row, data: { ...(row.data as It), qty: Math.max(0, (row.data as It).qty + delta) }, updated_at: T(at) }),
      edit: (patch: Partial<It>, at: number) => (row = { ...row, data: { ...(row.data as It), ...patch }, updated_at: T(at) }),
      push: (p: { data: unknown; deleted: boolean; updated_at: string; base: string | null }) => {
        if (p.base === null || Date.parse(p.base) !== Date.parse(row.updated_at)) return [];
        row = { ...row, data: p.data, deleted: p.deleted, updated_at: p.updated_at };
        return ['i'];
      },
    };
  }
  /** The host's phone. `answer: false`: the push arrives, its answer doesn't. */
  function phone(start: It) {
    let local: LocalMap = { 'item/i': start };
    let known: Known = { 'item/i': hash(start) };
    let base: Base = { 'item/i': { data: start, at: T(0) } };
    const apply = (changes: { value: unknown }[]) => changes.forEach((c) => (local = c.value === undefined ? {} : { 'item/i': c.value }));
    return {
      qty: () => (local['item/i'] as It).qty,
      item: () => local['item/i'] as It,
      set: (patch: Partial<It>) => (local = { 'item/i': { ...(local['item/i'] as It), ...patch } }),
      remove: () => (local = {}),
      pull: (r: Row) => {
        const p = planPull(local, known, [r], base);
        apply(p.changes);
        ({ known, base } = p);
      },
      push: (w: ReturnType<typeof world>, at: number, answer = true) => {
        const plan = planPush(local, known, T(at));
        const sent = planItems(plan.rows, base);
        base = sent.base;
        const written = sent.items.flatMap((i) => w.push(i));
        if (!answer) return null;
        const s = settleItems(sent.items, written, known, plan.known, base);
        ({ known, base } = s);
        return s.refused;
      },
    };
  }

  it('adds both changes up: the host offline, a member meanwhile', () => {
    const w = world(it0);
    const p = phone(it0);
    p.set({ qty: 9 });
    w.member(30, 60);
    p.pull(w.get());
    expect(p.qty()).toBe(39);
    // The same row read again (the overlap) changes nothing.
    p.pull(w.get());
    expect(p.qty()).toBe(39);
    expect(p.push(w, 120)).toEqual([]);
    expect(w.get().data).toEqual({ ...it0, qty: 39 });
  });

  it('refuses to overwrite what landed between the pull and the push, then merges', () => {
    const w = world(it0);
    const p = phone(it0);
    p.set({ qty: 8 });
    p.pull(w.get());
    w.member(5, 60);
    expect(p.push(w, 61)).toEqual(['i']);
    expect((w.get().data as It).qty).toBe(15);
    p.pull(w.get());
    expect(p.push(w, 62)).toEqual([]);
    expect([p.qty(), (w.get().data as It).qty]).toEqual([13, 13]);
  });

  it('does not count its own change twice when the answer was lost', () => {
    const w = world(it0);
    const p = phone(it0);
    p.set({ qty: 9 });
    expect(p.push(w, 60, false)).toBeNull();
    p.set({ qty: 8 });
    p.pull(w.get());
    expect(p.qty()).toBe(8);
    expect(p.push(w, 120)).toEqual([]);
    expect((w.get().data as It).qty).toBe(8);
  });

  it('merges a new item whose first push got no answer', () => {
    const w = world(it0);
    const sent = planItems(planPush({ 'item/i': it0 }, {}, T(0)).rows, {});
    w.member(-1, 60);
    const r = planPull({ 'item/i': { ...it0, qty: 12 } }, {}, [w.get()], sent.base);
    expect(r.changes[0].value).toEqual({ ...it0, qty: 11 });
  });

  it('sends a date the server takes, even from a late clock', () => {
    const w = world(it0);
    w.member(1, 3600);
    const p = phone(it0);
    p.set({ qty: 9 });
    p.pull(w.get());
    expect(p.push(w, 5)).toEqual([]);
    expect(Date.parse(w.get().updated_at)).toBeGreaterThan(Date.parse(T(3600)));
    expect((w.get().data as It).qty).toBe(10);
  });

  it('stops at zero, and keeps each other field as whoever changed it left it', () => {
    expect(mergeItem({ qty: 1 }, { qty: 0 }, { qty: 0 }).qty).toBe(0);
    expect(mergeItem({ qty: 0.3 }, { qty: 0.2 }, { qty: 0.4 }).qty).toBe(0.3);
    expect(mergeItem({ ...it0 }, { ...it0, name: 'Bandelettes X' }, { ...it0, minQty: 5 })).toEqual({ ...it0, name: 'Bandelettes X', minQty: 5 });
    // The same field on both sides: the host's.
    expect(mergeItem({ ...it0 }, { ...it0, minQty: 3 }, { ...it0, minQty: 5 }).minQty).toBe(3);
    // A field taken off on one side is off.
    expect(mergeItem({ ...it0 }, { ...it0 }, { id: 'i', qty: 10, name: 'Bandelettes' })).not.toHaveProperty('minQty');
    expect(mergeItem({ ...it0 }, { id: 'i', qty: 10, name: 'Bandelettes' }, { ...it0 })).not.toHaveProperty('minQty');
  });

  it("lets the host's deletion win", () => {
    const w = world(it0);
    const p = phone(it0);
    p.remove();
    w.member(3, 60);
    p.pull(w.get());
    expect(p.push(w, 61)).toEqual([]);
    expect(w.get()).toMatchObject({ deleted: true, data: null });
  });

  it('without a version to compare (first sync, a restored backup), the phone wins, but a private item stays private', () => {
    const mine = { ...it0, qty: 4 };
    const r = planPull({ 'item/i': mine }, {}, [row({ store: 'item', id: 'i', data: { ...it0, private: true } })]);
    expect(r.changes).toEqual([{ store: 'item', id: 'i', value: { ...mine, private: true } }]);
    // Shared again on purpose is written as false.
    expect(planPull({ 'item/i': { ...mine, private: false } }, {}, [row({ store: 'item', id: 'i', data: { ...it0, private: true } })]).changes).toEqual([]);
    // Deleted since, and it was private.
    expect(planPull({ 'item/i': mine }, {}, [row({ store: 'item', id: 'i', deleted: true, data: { private: true } })]).changes[0].value).toEqual({ ...mine, private: true });
  });
});

describe('applyToList', () => {
  const list = [{ id: 'a', v: 1 }, { id: 'b', v: 1 }, { id: 'c', v: 1 }];
  it('replaces, removes and adds while keeping order', () => {
    const out = applyToList(list, [{ id: 'b', value: { id: 'b', v: 2 } }, { id: 'c', value: undefined }, { id: 'd', value: { id: 'd', v: 1 } }]);
    expect(out).toEqual([{ id: 'a', v: 1 }, { id: 'b', v: 2 }, { id: 'd', v: 1 }]);
    expect(applyToList(list, [{ id: 'z', value: { id: 'z', v: 0 } }], true)[0].id).toBe('z');
    expect(applyToList(list, [])).toBe(list);
  });
});
