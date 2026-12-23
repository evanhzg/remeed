import { describe, expect, it } from 'vitest';
import { actionSecret, readAction, signAction } from './actionToken';
import { type Checkin, checkinPushes, helpToMe, latestAbout, mayAskAgain, openToMe, standOf } from './checkin';
import { CHECKIN_TTL_MS, readCheckin, signCheckin } from './checkinToken';

const NOW = Date.parse('2027-01-10T12:00:00Z');
const MIN = 60_000;
const ago = (m: number) => new Date(NOW - m * MIN).toISOString();
const row = (p: Partial<Checkin> = {}): Checkin => ({ id: 'q', kind: 'ask', person_id: 'paul', other_id: 'ana', state: null, note: null, asked_at: ago(1), arrived_at: null, answered_at: null, ...p });

describe('where a question stands', () => {
  it('sent, arrived only when the phone said so, then no answer after 15 minutes', () => {
    expect(standOf(row(), NOW)).toBe('sent');
    expect(standOf(row({ arrived_at: ago(1) }), NOW)).toBe('arrived');
    expect(standOf(row({ asked_at: ago(14.9) }), NOW)).toBe('sent');
    expect(standOf(row({ asked_at: ago(15), arrived_at: ago(14) }), NOW)).toBe('late');
    expect(standOf(row({ asked_at: ago(40), state: 'ok', answered_at: ago(2) }), NOW)).toBe('ok');
  });
  it('can be asked again once answered, or after an hour', () => {
    expect(mayAskAgain(undefined, NOW)).toBe(true);
    expect(mayAskAgain(row({ asked_at: ago(59) }), NOW)).toBe(false);
    expect(mayAskAgain(row({ asked_at: ago(60) }), NOW)).toBe(true);
    expect(mayAskAgain(row({ state: 'ok', answered_at: ago(0) }), NOW)).toBe(true);
  });
  it('the last word counts', () => {
    const help = row({ id: 'h', state: 'help', asked_at: ago(30), answered_at: ago(20) });
    const better = row({ id: 'b', kind: 'tell', state: 'ok', asked_at: ago(5), answered_at: ago(5) });
    expect(helpToMe([help], 'ana', NOW).map((c) => c.id)).toEqual(['h']);
    expect(helpToMe([help, better], 'ana', NOW)).toEqual([]);
    // A new question without an answer doesn't hide it.
    expect(helpToMe([row(), help], 'ana', NOW).map((c) => c.id)).toEqual(['h']);
    expect(helpToMe([help], 'paul', NOW)).toEqual([]);
    expect(latestAbout([help, better], 'ana', 'paul')?.id).toBe('b');
    expect(openToMe([row(), help], 'paul').map((c) => c.id)).toEqual(['q']);
    expect(openToMe([row()], 'ana')).toEqual([]);
  });
});

describe('who is notified', () => {
  const plan = (rows: Checkin[], more: object = {}) =>
    checkinPushes({ now: NOW, rows, names: { ana: 'Ana', paul: 'Paul' }, langs: { ana: 'fr', paul: 'fr' }, ...more }).map(({ userId, push }) => ({ to: userId, key: push.key, title: push.title, q: push.question, loud: push.loud }));
  const night = { start: NOW - 60 * MIN, end: NOW + 60 * MIN, on: true };

  it('a question to the person, with its answers; the answer to who asked', () => {
    expect(plan([row()])).toEqual([{ to: 'paul', key: 'check:q:ask', title: 'Ana vous demande : tout va bien ?', q: 'q', loud: undefined }]);
    expect(plan([row({ state: 'ok', answered_at: ago(0) })])).toMatchObject([{ to: 'ana', key: 'check:q:ok', title: 'Paul : tout va bien', q: undefined }]);
  });
  it('nothing old, and a backup run plans the same key', () => {
    expect(plan([row({ asked_at: ago(16) })])).toEqual([]);
    expect(plan([row({ asked_at: ago(10) })])).toMatchObject([{ key: 'check:q:ask' }]);
    expect(plan([row({ state: 'ok', asked_at: ago(50), answered_at: ago(20) })])).toEqual([]);
  });
  it('quiet hours hold a question, then let it go if it still waits', () => {
    expect(plan([row()], { quiet: { paul: night } })).toEqual([]);
    const over = { start: NOW - 480 * MIN, end: NOW - 1 * MIN, on: false };
    expect(plan([row({ asked_at: ago(200) })], { quiet: { paul: over } })).toMatchObject([{ key: 'check:q:ask' }]);
    expect(plan([row({ asked_at: ago(200) })], { quiet: { paul: { ...over, end: NOW - 20 * MIN } } })).toEqual([]);
    expect(plan([row({ kind: 'tell', state: 'ok', answered_at: ago(1) })], { quiet: { ana: night } })).toEqual([]);
  });
  it('the answer one waits for comes at any hour; a much later one can wait', () => {
    expect(plan([row({ asked_at: ago(30), state: 'ok', answered_at: ago(0) })], { quiet: { ana: night } })).toHaveLength(1);
    expect(plan([row({ asked_at: ago(200), state: 'ok', answered_at: ago(0) })], { quiet: { ana: night } })).toEqual([]);
  });
  it('a call for help is neither held nor muted, and louder', () => {
    const muted = new Set(['ana|paul', 'zoe|paul']);
    const help = [row({ state: 'help', note: 'chute', answered_at: ago(0) }), row({ id: 't', kind: 'tell', other_id: 'zoe', state: 'help', answered_at: ago(40) })];
    expect(plan(help, { quiet: { ana: night, zoe: night }, muted })).toMatchObject([{ to: 'ana', key: 'check:q:help', loud: true }, { to: 'zoe', key: 'check:t:help', loud: true }]);
  });
  it('muted: no question nor good news from them, but the answer to one’s own question', () => {
    expect(plan([row()], { muted: new Set(['paul|ana']) })).toEqual([]);
    expect(plan([row()], { muted: new Set(['ana|paul']) })).toHaveLength(1);
    expect(plan([row({ kind: 'tell', state: 'ok', answered_at: ago(0) })], { muted: new Set(['ana|paul']) })).toEqual([]);
    expect(plan([row({ state: 'ok', answered_at: ago(0) })], { muted: new Set(['ana|paul']) })).toHaveLength(1);
  });
});

describe('the token of a question', () => {
  const u = '00000000-0000-4000-8000-00000000000a';
  const q = '00000000-0000-4000-8000-0000000000aa';
  const endpoint = 'https://push.example.test/d';
  it('works for that device and that question, until it expires', async () => {
    const secret = (await actionSecret({ PUSH_ACTION_SECRET: 'x'.repeat(32) }))!;
    const token = await signCheckin(secret, { u, q, endpoint }, NOW);
    expect(await readCheckin(secret, token, endpoint, NOW + MIN)).toMatchObject({ u, q });
    expect(await readCheckin(secret, token, `${endpoint}2`, NOW)).toBeNull();
    expect(await readCheckin('y'.repeat(32), token, endpoint, NOW)).toBeNull();
    expect(await readCheckin(secret, token, endpoint, NOW + CHECKIN_TTL_MS)).toBeNull();
    const [body, sig] = token.split('.');
    expect(await readCheckin(secret, `${body}A.${sig}`, endpoint, NOW)).toBeNull();
    for (const bad of [null, '', 'a', 'a.b', 'a.b.c', 'x'.repeat(2000)]) expect(await readCheckin(secret, bad, endpoint, NOW)).toBeNull();
  });
  it('never passes for a reminder’s, nor the other way round', async () => {
    const secret = 'x'.repeat(32);
    expect((await readAction(secret, await signCheckin(secret, { u, q, endpoint }, NOW), NOW)).ok).toBe(false);
    const ring = await signAction(secret, { u, r: q, d: '2027-01-10', o: '2027-01-10 12:00', t: NOW, s: 's', k: 'k' }, NOW);
    expect(await readCheckin(secret, ring, endpoint, NOW)).toBeNull();
  });
});
