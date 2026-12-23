/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  allowedNotify,
  canSeeThread,
  canSignUp,
  canWrite,
  cleanScopes,
  forMembers,
  inviteLink,
  isInviteCode,
  memberPushes,
  timerPushes,
  type Message,
  messagePushes,
  parseThread,
  storeScope,
  threadPath,
  threadScope,
} from './circle';
import { planPushes, type Push } from './pushPlan';

const O = 'owner-1';
const M = 'member-1';
const V = 'viewer-1';

describe('storeScope (mirrors public.store_scope)', () => {
  it('maps every store', () => {
    expect(['entry', 'cgm', 'food', 'meal'].map((s) => storeScope(s, 'x'))).toEqual(['diabetes', 'diabetes', 'diabetes', 'diabetes']);
    expect(storeScope('settings', 'diabetes')).toBe('diabetes');
    expect(storeScope('settings', 'carelink')).toBe('diabetes');
    expect(storeScope('settings', 'bolus')).toBeNull();
    expect(storeScope('settings', 'packs')).toBeNull();
    expect(storeScope('settings', 'reminders-dismissed')).toBeNull();
    expect(storeScope('reminder', 'r')).toBe('reminders');
    expect(storeScope('item', 'i')).toBe('stock');
    expect(storeScope('move', 'm')).toBe('stock');
    expect(storeScope('list', 'l')).toBe('lists');
    expect(storeScope('listItem', 'l')).toBe('lists');
    expect(storeScope('unknown', 'x')).toBeNull();
  });

  it('matches the SQL function, case by case', () => {
    const sql = readFileSync(new URL('../supabase/migrations/20261217000000_circle.sql', import.meta.url), 'utf8');
    const fn = sql.slice(sql.indexOf('create function public.store_scope'), sql.indexOf('$$;', sql.indexOf('create function public.store_scope')));
    expect(fn).toContain("when p_store in ('entry', 'cgm', 'food', 'meal') then 'diabetes'");
    expect(fn).toContain("when p_store = 'settings' and p_id in ('diabetes', 'carelink') then 'diabetes'");
    expect(fn).toContain("when p_store = 'reminder' then 'reminders'");
    expect(fn).toContain("when p_store in ('item', 'move') then 'stock'");
    expect(fn).toContain("when p_store in ('list', 'listItem') then 'lists'");
  });
});

describe('canWrite', () => {
  const editor = { role: 'editor' as const, scopes: cleanScopes(['reminders', 'stock']) };
  it('lets an editor change the stores its scopes cover', () => {
    expect(canWrite(editor, 'reminder')).toBe(true);
    expect(canWrite(editor, 'item')).toBe(true);
    expect(canWrite(editor, 'move')).toBe(true);
    expect(canWrite(editor, 'list')).toBe(false);
  });
  it('never lets anyone write diabetes data or settings', () => {
    const all = { role: 'editor' as const, scopes: cleanScopes(['diabetes', 'reminders', 'stock', 'lists']) };
    expect(canWrite(all, 'entry')).toBe(false);
    expect(canWrite(all, 'settings', 'diabetes')).toBe(false);
  });
  it('refuses viewers and no share', () => {
    expect(canWrite({ role: 'viewer', scopes: ['reminders'] }, 'reminder')).toBe(false);
    expect(canWrite(null, 'reminder')).toBe(false);
  });
});

describe('scopes and threads', () => {
  it('cleans scope lists', () => {
    expect(cleanScopes(['stock', 'secrets', 'diabetes', 'stock'])).toEqual(['diabetes', 'stock']);
    expect(allowedNotify({ scopes: ['lists', 'reminders'] })).toEqual(['reminders', 'lists']);
  });
  it('parses thread keys like the SQL check', () => {
    expect(parseThread('reminder:abc-1')).toEqual({ kind: 'reminder', id: 'abc-1' });
    expect(parseThread('item:x_y.z')).toEqual({ kind: 'item', id: 'x_y.z' });
    expect(parseThread('entry:e1')).toBeNull();
    expect(parseThread('reminder:')).toBeNull();
    expect(parseThread('reminder:a b')).toBeNull();
    expect(threadScope('item:1')).toBe('stock');
    expect(threadScope('list:1')).toBe('lists');
  });
  it('lets the owner and covered members see a thread', () => {
    const shares = [{ owner_id: O, member_id: M, scopes: cleanScopes(['reminders']) }];
    expect(canSeeThread(O, O, 'item:1', [])).toBe(true);
    expect(canSeeThread(M, O, 'reminder:1', shares)).toBe(true);
    expect(canSeeThread(M, O, 'item:1', shares)).toBe(false);
    expect(canSeeThread(M, 'other-owner', 'reminder:1', shares)).toBe(false);
  });
  it('builds paths and links', () => {
    expect(threadPath(O, 'reminder:r1', 'Dentiste & co')).toBe('/thread/reminder%3Ar1?owner=owner-1&title=Dentiste%20%26%20co');
    expect(inviteLink('https://remeed.fr/', 'a'.repeat(32))).toBe(`https://remeed.fr/join?code=${'a'.repeat(32)}`);
    expect(isInviteCode('a'.repeat(32))).toBe(true);
    expect(isInviteCode('a'.repeat(31))).toBe(false);
    expect(isInviteCode("'; drop table--aaaaaaaaaaaaaaaaa")).toBe(false);
  });
  it('checks the join form', () => {
    expect(canSignUp({ name: 'Ana', email: 'ana@example.org', password: '0123456789' })).toBe(true);
    expect(canSignUp({ name: ' ', email: 'ana@example.org', password: '0123456789' })).toBe(false);
    expect(canSignUp({ name: 'Ana', email: 'ana@', password: '0123456789' })).toBe(false);
    expect(canSignUp({ name: 'Ana', email: 'ana@example.org', password: '012345678' })).toBe(false);
  });
});

describe('memberPushes', () => {
  const pushes: Push[] = [
    { key: 'b:2026-12-15', title: 'Insuline lente', body: 'x', url: '/log', category: 'diabetes' },
    { key: 's:low:0', title: 'Bientôt à court : Bandelettes', body: 'y', url: '/item/s', category: 'stock' },
    { key: 'a:2026-12-15', title: 'Dentiste', body: 'z', url: '/plan', category: 'reminders' },
    { key: 'test', title: 'no category', body: '', url: '/' },
  ];

  it('keeps only what is both granted and chosen, titled with the owner', () => {
    const out = memberPushes(pushes, { owner_id: O, scopes: ['stock', 'reminders'], notify: ['stock', 'diabetes'] }, 'Evan');
    expect(out).toEqual([
      { key: `circle:${O}:s:low:0`, title: 'Evan · Bientôt à court : Bandelettes', body: 'y', url: `/item/s?owner=${O}`, category: 'stock' },
    ]);
  });

  it('opens the space for anything else', () => {
    expect(memberPushes(pushes, { owner_id: O, scopes: ['reminders'], notify: ['reminders'] }, 'Evan')[0].url).toBe(`/circle/${O}`);
  });

  it('says nothing of an item kept private: low, prescription, opened or to change', () => {
    const now = Date.parse('2026-12-16T10:00:00Z');
    const item = { id: 's', name: 'CGM sensor', type: 'sensor' as const, icon: 'pulse', unit: 'u', qty: 0, minQty: 1, leadDays: 7, createdAt: 1, changeEveryDays: 10, lastChangedAt: now - 10 * 86_400_000 };
    const change = { id: 'c', kind: 'change' as const, title: 'CGM sensor', itemId: 's', enabled: true };
    const plan = (keep: boolean) => planPushes(forMembers({ now, tz: 'UTC', lang: 'fr' as const, entries: [], reminders: [change], items: [{ ...item, private: keep }] }));
    expect(plan(false).map((p) => p.category).sort()).toEqual(['reminders', 'stock']);
    expect(plan(true)).toEqual([]);
  });

  it('sends nothing without a choice', () => {
    expect(memberPushes(pushes, { owner_id: O, scopes: ['diabetes', 'stock', 'reminders'], notify: [] }, 'Evan')).toEqual([]);
  });
});

describe('messagePushes', () => {
  const now = Date.parse('2026-12-16T10:00:00Z');
  const msg = (over: Partial<Message>): Message => ({
    id: 'm1',
    owner_id: O,
    thread: 'reminder:r1',
    author_id: M,
    body: 'Je peux t’y emmener',
    remind_at: null,
    created_at: '2026-12-16T09:58:00Z',
    ...over,
  });
  const base = {
    now,
    shares: [
      { owner_id: O, member_id: M, scopes: cleanScopes(['reminders']) },
      { owner_id: O, member_id: V, scopes: cleanScopes(['diabetes']) },
    ],
    names: { [O]: 'Evan', [M]: 'Ana' },
    titles: { [`${O}|reminder:r1`]: 'Dentiste' },
    langs: { [O]: 'fr' as const, [M]: 'en' as const },
  };

  it('tells followers about a new message, not its author, not someone who lost access', () => {
    const out = messagePushes({
      ...base,
      messages: [msg({})],
      follows: [
        { user_id: O, owner_id: O, thread: 'reminder:r1' },
        { user_id: M, owner_id: O, thread: 'reminder:r1' },
        { user_id: V, owner_id: O, thread: 'reminder:r1' },
      ],
    });
    expect(out).toEqual([
      {
        userId: O,
        push: { key: 'msg:m1', title: 'Ana · Dentiste', body: 'Je peux t’y emmener', url: `/thread/reminder%3Ar1?owner=${O}` },
      },
    ]);
  });

  it('on the instant path: every follower but the author, even if the database clock is ahead', () => {
    const fresh = msg({ author_id: V, created_at: '2026-12-16T10:00:02Z' });
    const out = messagePushes({
      ...base,
      messages: [fresh],
      follows: [O, M, V, 'stranger'].map((user_id) => ({ user_id, owner_id: O, thread: 'reminder:r1' })),
    });
    expect(out.map((o) => [o.userId, o.push.key])).toEqual([
      [O, 'msg:m1'],
      [M, 'msg:m1'],
    ]);
  });

  it('names a photo instead of sending it', () => {
    const follows = [{ user_id: O, owner_id: O, thread: 'reminder:r1' }];
    const bodies = [msg({ body: '', photo: true }), msg({ id: 'm2', body: 'La boîte', photo: true })].map(
      (m) => messagePushes({ ...base, messages: [m], follows })[0].push.body,
    );
    expect(bodies).toEqual(['📷 Photo', '📷 La boîte']);
  });

  it('ignores old messages', () => {
    const out = messagePushes({ ...base, messages: [msg({ created_at: '2026-12-16T09:30:00Z' })], follows: [{ user_id: O, owner_id: O, thread: 'reminder:r1' }] });
    expect(out).toEqual([]);
  });

  it('holds messages during quiet hours, then gives them together', () => {
    const follows = [{ user_id: O, owner_id: O, thread: 'reminder:r1' }];
    const t = (iso: string) => Date.parse(`2026-12-16T${iso}Z`);
    const quiet = (on: boolean) => ({ [O]: { on, start: t('00:00:00'), end: t('07:00:00') } });
    const night = [msg({ id: 'a', created_at: '2026-12-16T01:00:00Z' }), msg({ id: 'b', created_at: '2026-12-16T06:55:00Z' })];
    expect(messagePushes({ ...base, now: t('06:56:00'), messages: night, follows, quiet: quiet(true) })).toEqual([]);
    const morning = messagePushes({ ...base, now: t('07:01:00'), messages: [...night, msg({ id: 'c', created_at: '2026-12-16T07:00:30Z' })], follows, quiet: quiet(false) });
    expect(morning.map((m) => [m.push.key, m.push.title])).toEqual([
      ['msg:c', 'Ana · Dentiste'],
      [`msgs:${t('07:00:00')}`, '2 nouveaux messages'],
    ]);
    expect(messagePushes({ ...base, now: t('07:01:00'), messages: night.slice(0, 1), follows, quiet: quiet(false) }).map((m) => m.push.key)).toEqual(['msg:a']);
    expect(messagePushes({ ...base, now: t('07:16:00'), messages: night, follows, quiet: quiet(false) })).toEqual([]);
  });

  it('rings a note at its time for the author, even alone, and for followers', () => {
    const note = msg({ id: 'n1', author_id: O, created_at: '2026-12-15T08:00:00Z', remind_at: '2026-12-16T09:55:00Z' });
    const alone = messagePushes({ ...base, messages: [note], follows: [] });
    expect(alone).toEqual([
      { userId: O, push: { key: `rem:n1:${Date.parse('2026-12-16T09:55:00Z')}`, title: 'Rappel · Dentiste', body: note.body, url: `/thread/reminder%3Ar1?owner=${O}` } },
    ]);
    const shared = messagePushes({ ...base, messages: [note], follows: [{ user_id: M, owner_id: O, thread: 'reminder:r1' }] });
    expect(shared.map((s) => [s.userId, s.push.title])).toEqual([
      [O, 'Rappel · Dentiste'],
      [M, 'Reminder · Dentiste'],
    ]);
  });

  it('does not ring a note before its time or much later', () => {
    const later = msg({ created_at: '2026-12-15T08:00:00Z', remind_at: '2026-12-16T10:30:00Z' });
    const missed = msg({ created_at: '2026-12-15T08:00:00Z', remind_at: '2026-12-16T08:00:00Z' });
    expect(messagePushes({ ...base, messages: [later, missed], follows: [] })).toEqual([]);
  });
});

describe('sync pulls only the signed-in account', () => {
  it('filters every records query on user_id', () => {
    const src = readFileSync(new URL('./sync.ts', import.meta.url), 'utf8');
    const reads = src.split('\n').filter((l) => l.includes(".from('records').select("));
    expect(reads.length).toBeGreaterThan(1);
    for (const l of reads) expect(l).toMatch(/\.eq\('user_id', /);
  });
});

describe('shared goals', () => {
  it('maps goals and steps to their scope, like the SQL of the goals share migration', () => {
    expect([storeScope('goal', 'g'), storeScope('step', 's'), threadScope('goal:g')]).toEqual(['goals', 'goals', 'goals']);
    expect(canWrite({ role: 'editor', scopes: ['goals'] }, 'step')).toBe(true);
    expect(canWrite({ role: 'viewer', scopes: ['goals'] }, 'step')).toBe(false);
    const sql = readFileSync(new URL('../supabase/migrations/20261219000000_goals_share.sql', import.meta.url), 'utf8');
    expect(sql).toContain("when p_store in ('goal', 'step') then 'goals'");
    expect(sql).toContain("when 'goal' then 'goals'");
  });

  it('offers no goal notifications to choose', () => {
    expect(allowedNotify({ scopes: ['goals', 'stock'] })).toEqual(['stock']);
  });

  it('keeps members, but not the owner, off the thread of a goal that is not shared', () => {
    const now = Date.parse('2026-12-17T10:00:00Z');
    const at = new Date(now - 60_000).toISOString();
    const input = {
      now,
      messages: [{ id: 'x', owner_id: O, thread: 'goal:g1', author_id: M, body: 'hi', remind_at: at, created_at: at }],
      follows: [O, V].map((u) => ({ user_id: u, owner_id: O, thread: 'goal:g1' })),
      shares: [M, V].map((u) => ({ owner_id: O, member_id: u, scopes: ['goals' as const] })),
      names: {},
      titles: {},
      langs: {},
    };
    const told = (hidden?: Set<string>) => [...new Set(messagePushes({ ...input, hidden }).map((p) => p.userId))].sort();
    expect(told()).toEqual([M, O, V].sort());
    expect(told(new Set([`${O}|goal:g1`]))).toEqual([O]);
  });
});

describe('timerPushes', () => {
  const NOW = 1_000_000_000_000;
  const step = (p: Record<string, unknown> = {}) => ({ owner: 'o', id: 's1', goalId: 'g1', title: 'Pâtes', kind: 'timer', endsAt: NOW - 30_000, ...p });
  const goals = { 'o|g1': { title: 'Dîner', shared: true } };
  const follows = [{ user_id: 'm', owner_id: 'o', thread: 'goal:g1' }];
  const shares = [{ owner_id: 'o', member_id: 'm', scopes: ['goals' as const] }];
  const run = (over: Record<string, unknown> = {}) => timerPushes({ now: NOW, steps: [step()], goals, follows, shares, langs: { o: 'fr', m: 'en' }, ...over });

  it('tells the owner and the followers who see the goal, once per timer', () => {
    const out = run();
    expect(out.map((o) => o.userId).sort()).toEqual(['m', 'o']);
    const owner = out.find((o) => o.userId === 'o')!.push;
    expect(owner).toMatchObject({ key: `timer:s1:${NOW - 30_000}`, title: '⏱ Pâtes terminé', body: 'Dîner', url: '/goals/g1' });
    const member = out.find((o) => o.userId === 'm')!.push;
    expect(member.title).toBe('⏱ Pâtes finished');
    expect(member.url).toBe('/circle/o?goal=g1');
  });
  it('skips done, not yet ended, too old and non-timer steps', () => {
    expect(run({ steps: [step({ done: true })] })).toEqual([]);
    expect(run({ steps: [step({ endsAt: NOW + 1000 })] })).toEqual([]);
    expect(run({ steps: [step({ endsAt: NOW - 200_000 })] })).toEqual([]);
    expect(run({ steps: [step({ kind: 'check' })] })).toEqual([]);
    expect(run({ steps: [step({ endsAt: undefined })] })).toEqual([]);
  });
  it('keeps members out when the goal is not shared or their scope is gone', () => {
    expect(run({ goals: { 'o|g1': { title: 'Dîner' } } }).map((o) => o.userId)).toEqual(['o']);
    expect(run({ shares: [] }).map((o) => o.userId)).toEqual(['o']);
  });
});
