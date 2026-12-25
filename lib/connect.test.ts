import { describe, expect, it } from 'vitest';
import { clock, coarse, connectLink, type ConnectRequest, type ConnectState, isWaiting, readConnect, spaced, stepOf, tokenIn, typedCode, typedTag, validTag } from './connect';
import { connectWords } from './connectText';

const T = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const req = (p: Partial<ConnectRequest> = {}): ConnectRequest => ({ id: 'a', name: 'Ana', role: 'viewer', scopes: ['reminders'], state: 'asked', left: 100, person: null, ...p });
const state = (p: Partial<ConnectState> = {}): ConnectState => ({ tag: null, available: null, incoming: null, outgoing: null, ...p });
const none: ReadonlySet<string> = new Set();

describe('what the server answers', () => {
  it('reads it, and drops scopes it does not know', () => {
    const s = readConnect({ tag: 'ana', available: { token: T, near: false, left: 299 }, incoming: null, outgoing: { ...req(), scopes: ['goals', 'x', 'reminders'], state: 'done', person: 'p' } });
    expect(s).toEqual({ tag: 'ana', available: { token: T, near: false, left: 299 }, incoming: null, outgoing: req({ scopes: ['reminders', 'goals'], state: 'done', person: 'p' }) });
  });
  it('a database without it yet is not an answer', () => {
    for (const v of [null, undefined, [], {}, 'x', { tag: 'a' }]) expect(readConnect(v)).toBeNull();
  });
  it('a request it cannot read is none', () => {
    expect(readConnect({ available: null, incoming: { id: 'a', state: 'blocked' }, outgoing: 3 })).toEqual(state());
  });
});

describe('where to pick up', () => {
  it('goes to what is under way, before anything finished', () => {
    const done = req({ id: 'old', state: 'done' });
    expect(stepOf(state({ incoming: done, outgoing: req() }), none)).toEqual({ side: 'sender', request: req() });
    expect(stepOf(state({ incoming: req({ state: 'accepted' }), outgoing: done }), none)?.side).toBe('receiver');
    const available = { token: T, near: false, left: 10 };
    expect(stepOf(state({ available, incoming: req({ state: 'ended' }) }), none)).toEqual({ side: 'receiver', available });
  });
  it('shows how it finished until it is put away', () => {
    const s = state({ outgoing: req({ state: 'ended' }) });
    expect(stepOf(s, none)?.side).toBe('sender');
    expect(stepOf(s, new Set(['a']))).toBeNull();
    // What is under way can't be put away.
    expect(stepOf(state({ outgoing: req() }), new Set(['a']))).not.toBeNull();
  });
  it('asks again only while something is under way', () => {
    expect(isWaiting(null)).toBe(false);
    expect(isWaiting(state({ incoming: req({ state: 'done' }), outgoing: req({ state: 'ended' }) }))).toBe(false);
    expect(isWaiting(state({ outgoing: req({ state: 'accepted' }) }))).toBe(true);
    expect(isWaiting(state({ available: { token: T, near: true, left: 1 } }))).toBe(true);
  });
});

describe('the QR code', () => {
  it('holds a link that is read back', () => {
    expect(connectLink('https://remeed.fr/', T)).toBe(`https://remeed.fr/connect?with=${T}`);
    expect(tokenIn(connectLink('https://remeed.fr', T))).toBe(T);
  });
  it("is read back from a branch's own site on dev.remeed.fr", () => {
    expect(tokenIn(connectLink('https://dev.remeed.fr/b/persona-pr7-first-run', T))).toBe(T);
    expect(tokenIn(`https://dev.remeed.fr/b/fix-a-9f0c4f/connect/?with=${T}`)).toBe(T);
  });
  it('any other code is not one', () => {
    for (const c of ['', '3400935955838', `https://remeed.fr/join?code=${T}`, 'https://remeed.fr/connect?with=1', 'https://remeed.fr/connect', `https://remeed.fr/b/connect?with=${T}`, `https://remeed.fr/x/connect?with=${T}`, `https://remeed.fr/b/x/y/connect?with=${T}`, T]) expect(tokenIn(c)).toBeNull();
  });
});

describe('tag, code, position, time', () => {
  it('a tag as typed', () => {
    expect(typedTag('@Ana-Lou_3 é')).toBe('analou_3');
    expect(validTag('ab')).toBe(false);
    expect(validTag('a_b')).toBe(true);
    expect(typedTag('a'.repeat(30))).toHaveLength(20);
  });
  it('a code as typed and as read out', () => {
    expect(typedCode('12 34-56 7')).toBe('123456');
    expect(spaced('012345')).toBe('012 345');
  });
  it('a position leaves the phone rounded to about 100 m', () => {
    expect(coarse({ latitude: 48.8566123, longitude: -2.3522987 })).toEqual({ lat: 48.857, lon: -2.352 });
  });
  it('time left', () => {
    expect([clock(300), clock(65), clock(9), clock(0)]).toEqual(['5:00', '1:05', '0:09', '0:00']);
  });
});

describe('the words', () => {
  it('exist for every refusal, in both languages', () => {
    for (const w of [connectWords.fr, connectWords.en])
      for (const e of ['name', 'form', 'open', 'gone', 'already', 'full', 'consent', 'rate', 'taken', 'changes', 'server'] as const) expect(w.errors[e]).toBeTruthy();
  });
});
