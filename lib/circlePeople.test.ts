import { describe, expect, it } from 'vitest';
import { groupPeople, type Link, type PeopleInput, readKey, remaining, unreadCount } from './circlePeople';

const ME = 'me';
const now = Date.parse('2026-12-23T12:00:00Z');
const ago = (days: number) => new Date(now - days * 86_400_000).toISOString();
const link = (owner_id: string, member_id: string, over: Partial<Link> = {}): Link => ({ owner_id, member_id, role: 'viewer', scopes: ['reminders'], notify: [], created_at: ago(30), ...over });

const input = (over: Partial<PeopleInput> = {}): PeopleInput => ({
  me: ME,
  mine: [],
  theirs: [],
  profiles: {},
  words: {},
  seen: [],
  said: [],
  read: {},
  since: ago(2),
  visited: {},
  now,
  ...over,
});

describe('one card per person', () => {
  it('even when sharing goes both ways', () => {
    const people = groupPeople(input({ mine: [link(ME, 'sam', { scopes: ['stock'] })], theirs: [link('sam', ME)], profiles: { sam: { name: 'Sam', color: '#4f7cdb' } } }));
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ id: 'sam', name: 'Sam', color: '#4f7cdb', mine: { scopes: ['stock'] }, theirs: { scopes: ['reminders'] } });
  });

  it('leaves out links that are not mine', () => {
    expect(groupPeople(input({ mine: [link('x', 'y')], theirs: [link('x', 'y')] }))).toEqual([]);
  });

  it('calls them by my name for them, and keeps theirs', () => {
    const [p] = groupPeople(input({ mine: [link(ME, 'sam')], profiles: { sam: { name: 'Samuel', color: null } }, words: { sam: { relation: 'sibling', label: null, nickname: 'Sam' } } }));
    expect(p).toMatchObject({ name: 'Sam', profileName: 'Samuel' });
  });

  it('says when they last opened my space, only of what is still shared, and nothing when it cannot be told', () => {
    const mine = [link(ME, 'sam', { scopes: ['reminders'] })];
    const seen = [
      { member_id: 'sam', scope: 'reminders' as const, seen_at: ago(1) },
      { member_id: 'sam', scope: 'stock' as const, seen_at: ago(0) },
    ];
    expect(groupPeople(input({ mine, seen }))[0].seenAt).toBe(ago(1));
    expect(groupPeople(input({ mine }))[0].seenAt).toBeNull();
    expect(groupPeople(input({ mine, seen: null }))[0].seenAt).toBeUndefined();
    expect(groupPeople(input({ theirs: [link('sam', ME)], seen }))[0].seenAt).toBeUndefined();
  });

  it('counts their messages not read yet, per discussion, newest first', () => {
    const said = [
      { owner_id: ME, thread: 'list:a', author_id: 'sam', created_at: ago(1) },
      { owner_id: ME, thread: 'list:a', author_id: 'sam', created_at: ago(0.5) },
      { owner_id: 'sam', thread: 'item:b', author_id: 'sam', created_at: ago(0.2) },
      { owner_id: ME, thread: 'list:old', author_id: 'sam', created_at: ago(5) },
      { owner_id: ME, thread: 'list:read', author_id: 'sam', created_at: ago(1) },
      { owner_id: ME, thread: 'list:a', author_id: 'other', created_at: ago(0.1) },
    ];
    const [p] = groupPeople(input({ mine: [link(ME, 'sam')], said, read: { [readKey(ME, 'list:read')]: ago(0.9) } }));
    expect(p.unread.map((u) => [u.owner, u.thread, u.count])).toEqual([
      ['sam', 'item:b', 1],
      [ME, 'list:a', 2],
    ]);
    expect(unreadCount(p)).toBe(3);
  });

  it('marks who joined lately until their page was opened, from the first link between us', () => {
    const recent = { mine: [link(ME, 'sam', { created_at: ago(3) })] };
    expect(groupPeople(input(recent))[0].isNew).toBe(true);
    expect(groupPeople(input({ ...recent, visited: { sam: true } }))[0].isNew).toBe(false);
    expect(groupPeople(input({ ...recent, theirs: [link('sam', ME, { created_at: ago(90) })] }))[0].isNew).toBe(false);
  });

  it('puts first who needs an answer, then by name', () => {
    const people = groupPeople(
      input({
        mine: [link(ME, 'z'), link(ME, 'a'), link(ME, 'new', { created_at: ago(1) })],
        profiles: { z: { name: 'Zoé', color: null }, a: { name: 'Ana', color: null }, new: { name: 'Noé', color: null } },
      }),
    );
    expect(people.map((p) => p.name)).toEqual(['Noé', 'Ana', 'Zoé']);
  });
});

describe('how long an invitation still works', () => {
  const inMs = (ms: number) => new Date(now + ms).toISOString();
  it('in days, then hours, then "soon"', () => {
    expect(remaining(inMs(7 * 86_400_000), now)).toEqual({ unit: 'days', n: 7 });
    expect(remaining(inMs(7 * 86_400_000 - 60_000), now)).toEqual({ unit: 'days', n: 7 });
    expect(remaining(inMs(40 * 3_600_000), now)).toEqual({ unit: 'days', n: 2 });
    expect(remaining(inMs(20 * 3_600_000), now)).toEqual({ unit: 'hours', n: 20 });
    expect(remaining(inMs(10 * 60_000), now)).toEqual({ unit: 'soon', n: 0 });
  });
});
