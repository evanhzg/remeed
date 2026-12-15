import { describe, expect, it } from 'vitest';
import { applyToList, hash, type Known, planPull, planPush, type Row, stable } from './syncCore';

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

describe('applyToList', () => {
  const list = [{ id: 'a', v: 1 }, { id: 'b', v: 1 }, { id: 'c', v: 1 }];
  it('replaces, removes and adds while keeping order', () => {
    const out = applyToList(list, [{ id: 'b', value: { id: 'b', v: 2 } }, { id: 'c', value: undefined }, { id: 'd', value: { id: 'd', v: 1 } }]);
    expect(out).toEqual([{ id: 'a', v: 1 }, { id: 'b', v: 2 }, { id: 'd', v: 1 }]);
    expect(applyToList(list, [{ id: 'z', value: { id: 'z', v: 0 } }], true)[0].id).toBe('z');
    expect(applyToList(list, [])).toBe(list);
  });
});
