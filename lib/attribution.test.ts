import { describe, expect, it } from 'vitest';
import { actorsOf, attribute, goalShares, ME, othersActed, resolveWho, stepShares } from './attribution';
import { clearOtherKinds, type Step } from './goals';

const mk = (o: Partial<Step>): Step => ({ id: 's', goalId: 'g', title: 's', kind: 'check', createdAt: 1, updatedAt: 1, ...o });
const apply = (s: Step, p: Partial<Step>, who: string): Step => ({ ...s, ...p, ...attribute(s, p, who) });

describe('attribute', () => {
  it('a checkbox remembers who ticked it, and forgets when unticked', () => {
    let s = apply(mk({}), { done: true }, 'ana');
    expect(s.doneBy).toBe('ana');
    s = apply(s, { done: false }, 'bob');
    expect(s.doneBy).toBeUndefined();
    s = apply(s, { done: true }, 'bob');
    expect(s.doneBy).toBe('bob');
    // Ticking something already ticked changes nothing.
    expect(attribute(s, { done: true }, 'ana')).toEqual({});
  });

  it('a timer credits whoever ended it', () => {
    const t = mk({ kind: 'timer', durationSec: 60 });
    expect(attribute(t, { done: true, endsAt: undefined }, 'ana')).toEqual({ doneBy: 'ana' });
    expect(attribute(t, { endsAt: 9 }, 'ana')).toEqual({});
  });

  it('a slider credits each stop to the person who reached it', () => {
    const base = mk({ kind: 'slider', stops: ['a', 'b', 'c', 'd'], stop: 0 });
    let s = apply(base, { stop: 2 }, 'ana'); // ana reaches stops 1 and 2
    expect(s.stopBy).toEqual(['', 'ana', 'ana']);
    s = apply(s, { stop: 3 }, 'bob');
    expect(s.stopBy).toEqual(['', 'ana', 'ana', 'bob']);
    s = apply(s, { stop: 1 }, 'bob'); // back: later stops are forgotten
    expect(s.stopBy).toEqual(['', 'ana']);
    s = apply(s, { stop: 0 }, 'bob');
    expect(s.stopBy).toBeUndefined();
    expect(attribute(base, { stop: 0 }, 'ana')).toEqual({});
  });

  it('a slider that already stood somewhere keeps the unknown for the stops before', () => {
    const s = apply(mk({ kind: 'slider', stops: ['a', 'b', 'c'], stop: 1 }), { stop: 2 }, 'ana');
    expect(s.stopBy).toEqual(['', '', 'ana']);
  });

  it('a counter records each increment under whoever made it', () => {
    let s = mk({ kind: 'counter', value: 0, target: 10 });
    s = apply(s, { value: 3 }, 'ana');
    s = apply(s, { value: 4 }, 'bob');
    s = apply(s, { value: 6 }, 'ana');
    expect(s.contrib).toEqual({ ana: 5, bob: 1 });
  });

  it('taking some back removes from the actor first, then the others', () => {
    let s = mk({ kind: 'number', value: 10, target: 20, contrib: { ana: 6, bob: 4 } });
    s = apply(s, { value: 8 }, 'bob');
    expect(s.contrib).toEqual({ ana: 6, bob: 2 });
    s = apply(s, { value: 3 }, 'bob'); // 5 back: bob's 2, then 3 of ana's
    expect(s.contrib).toEqual({ ana: 3 });
    s = apply(s, { value: 0 }, 'ana');
    expect(s.contrib).toBeUndefined();
  });

  it('decimals do not drift', () => {
    let s = mk({ kind: 'number', value: 0, target: 5 });
    for (let i = 1; i <= 3; i++) s = apply(s, { value: Math.round(i * 1.1 * 10) / 10 }, 'ana');
    expect(s.contrib).toEqual({ ana: 3.3 });
  });

  it('adds nothing when the progress did not change, or the kind changed', () => {
    const c = mk({ kind: 'counter', value: 2, target: 5, contrib: { ana: 2 } });
    expect(attribute(c, { value: 2, title: 'x' }, 'bob')).toEqual({});
    expect(attribute(c, { title: 'x' }, 'bob')).toEqual({});
    expect(attribute(c, { kind: 'check', done: true }, 'bob')).toEqual({});
  });

  it('is cleared with the other fields of a kind', () => {
    expect(clearOtherKinds('check')).toMatchObject({ stopBy: undefined, contrib: undefined });
    expect('doneBy' in clearOtherKinds('check')).toBe(false);
    expect('contrib' in clearOtherKinds('counter')).toBe(false);
    expect(clearOtherKinds('slider')).toMatchObject({ doneBy: undefined });
  });
});

describe('shares of progress', () => {
  const O = 'owner';
  it('resolves signed-out authorship to the owner', () => {
    expect(resolveWho(ME, O)).toBe(O);
    expect(resolveWho(undefined, O)).toBe(O);
    expect(resolveWho('ana', O)).toBe('ana');
  });

  it('a step splits between its authors and sums to its progress', () => {
    expect(stepShares(mk({ done: true, doneBy: 'ana' }), O)).toEqual([{ who: 'ana', share: 1 }]);
    expect(stepShares(mk({ done: true }), O)).toEqual([{ who: '', share: 1 }]);
    expect(stepShares(mk({}), O)).toEqual([]);
    const slider = mk({ kind: 'slider', stops: ['a', 'b', 'c', 'd', 'e'], stop: 3, stopBy: ['', 'ana', 'ana', 'bob'] });
    const sh = stepShares(slider, O);
    expect(sh.map((x) => x.who)).toEqual(['ana', 'bob']);
    expect(sh.reduce((n, x) => n + x.share, 0)).toBeCloseTo(0.75);
    expect(sh[0].share).toBeCloseTo(0.5);
    const counter = mk({ kind: 'counter', value: 4, target: 8, contrib: { ana: 3, [ME]: 1 } });
    expect(stepShares(counter, O)).toEqual([{ who: 'ana', share: 0.375 }, { who: O, share: 0.125 }].sort((a, b) => a.who.localeCompare(b.who)));
    // Progress nobody is credited for (before attribution existed) stays uncredited.
    expect(stepShares(mk({ kind: 'counter', value: 4, target: 8, contrib: { ana: 1 } }), O)).toEqual([{ who: 'ana', share: 0.125 }, { who: '', share: 0.375 }]);
  });

  it('a goal bar is the people\'s shares of the whole', () => {
    const steps = [mk({ id: 'a', done: true, doneBy: 'ana' }), mk({ id: 'b', done: true, doneBy: 'bob' }), mk({ id: 'c', kind: 'counter', value: 2, target: 4, contrib: { ana: 2 } }), mk({ id: 'd' })];
    const sh = goalShares(steps, O);
    expect(sh).toEqual([{ who: 'ana', share: 0.375 }, { who: 'bob', share: 0.25 }]);
    expect(goalShares([], O)).toEqual([]);
  });

  it('knows who acted', () => {
    const steps = [mk({ id: 'a', done: true, doneBy: 'ana' }), mk({ id: 'b', done: true, doneBy: ME }), mk({ id: 'c', kind: 'slider', stops: ['x', 'y'], stop: 1, stopBy: ['', 'bob'] })];
    expect(actorsOf(steps, O)).toEqual(['ana', 'bob', O]);
    expect(othersActed(steps, O)).toBe(true);
    expect(othersActed([steps[1]], O)).toBe(false);
  });
});
