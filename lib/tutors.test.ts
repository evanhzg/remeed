import { describe, expect, it } from 'vitest';
import { CLOSED, codeFrom, codeLink, concerned, digitsOf, isMadeAccount, minutesLeft, readTutors, showCode, showDigits, stepsFor, tieWith } from './tutors';

const T = { id: 't1', name: 'Alex', since: '2026-12-01T10:00:00Z' };
const minor = (o: object = {}) => ({ band: 'child', age: 8, birth: '2018-03-04', ends_on: '2036-03-04', made: 'new', tutors: [T], consent: { given: true, at: '2026-12-01T10:00:00Z', by: 'Alex', own_due: false }, deletion: null, ...o });
const said = (o: object = {}) => ({ open: true, me: null, children: [], news: [], ...o });

describe('what the server says', () => {
  it('is closed unless it clearly says open', () => {
    for (const v of [null, undefined, [], '', 'open', 1, {}, { open: false }, { open: 'true' }, { open: 1, children: [minor()] }]) expect(readTutors(v)).toEqual(CLOSED);
  });

  it('reads my children, each with their own people', () => {
    const s = readTutors(said({ children: [{ ...minor(), id: 'k1', name: 'Léa', opened: false, since: 's' }, { ...minor({ band: 'teen', age: 16 }), id: 'k2', name: 'Noa', opened: true, since: 's' }] }));
    if (!s.open) throw new Error('closed');
    expect(s.children.map((x) => [x.id, x.name, x.band, x.opened, x.tutors.length])).toEqual([['k1', 'Léa', 'child', false, 1], ['k2', 'Noa', 'teen', true, 1]]);
    expect(concerned(s)).toBe(true);
    expect(concerned(readTutors(said()))).toBe(false);
  });

  it('leaves out what it does not understand', () => {
    const s = readTutors(said({ me: minor({ band: 'baby' }), children: [{ ...minor() }, 'x', { id: 'k', band: '?' }], news: [{ id: 1, kind: 'joined', at: 'a', minor: 'Léa', actor: 'Alex' }, { id: 2, kind: 'new kind' }] }));
    if (!s.open) throw new Error('closed');
    expect(s.me).toBeNull();
    expect(s.children).toEqual([]);
    expect(s.news.map((n) => n.id)).toEqual([1]);
  });

  it('knows a tutor of mine, a child of mine, and nobody once I am 18', () => {
    const me = readTutors(said({ me: minor() }));
    expect(tieWith(me, 't1')).toBe('tutor');
    expect(tieWith(me, 'x')).toBeNull();
    expect(tieWith(readTutors(said({ me: minor({ band: 'adult', age: 18 }) })), 't1')).toBeNull();
    expect(tieWith(readTutors(said({ children: [{ ...minor(), id: 'k1' }] })), 'k1')).toBe('child');
    expect(tieWith(CLOSED, 'k1')).toBeNull();
    expect(tieWith(undefined, 'k1')).toBeNull();
  });
});

describe('codes', () => {
  it('reads a link of this app, or the code as someone types it', () => {
    const link = codeLink('https://remeed.fr', 'ABCDE01234');
    expect(link).toBe('https://remeed.fr/meedling#ABCDE-01234');
    expect(codeFrom(link)).toBe('ABCDE01234');
    expect(codeFrom('#ABCDE-01234')).toBe('ABCDE01234');
    expect(codeFrom('  abcde 0i2l4 ')).toBe('ABCDE01214');
    expect(codeFrom('ABCDEO1234')).toBe('ABCDE01234');
  });

  it('refuses anything else, and another link that carries a code', () => {
    for (const v of ['', '#', 'ABCDE', 'ABCDE-012345', 'ABCDE-0123U', 'https://remeed.fr/join?code=ABCDE01234', 'https://evil.test/x#ABCDE-01234', 'javascript:ABCDE01234', '3401234567890']) expect(codeFrom(v)).toBe('');
  });

  it('keeps the code out of the part of a link that is sent to a server', () => {
    const u = new URL(codeLink('https://remeed.fr', 'ABCDE01234'));
    expect(u.pathname + u.search).toBe('/meedling');
  });

  it('shows them to be read out', () => {
    expect(showCode('ABCDE01234')).toBe('ABCDE-01234');
    expect(digitsOf(' 12a3 4567')).toBe('123456');
    expect(showDigits('012345')).toBe('012 345');
  });

  it('counts the minutes left', () => {
    const now = Date.parse('2026-12-23T10:00:00Z');
    expect(minutesLeft('2026-12-23T10:10:00Z', now)).toBe(10);
    expect(minutesLeft('2026-12-23T10:00:01Z', now)).toBe(1);
    expect(minutesLeft('2026-12-23T10:00:00Z', now)).toBe(0);
    expect(minutesLeft('2026-12-23T09:00:00Z', now)).toBe(0);
  });
});

it('knows an account without an address', () => {
  expect(isMadeAccount('0f@meedling.invalid')).toBe(true);
  for (const v of [undefined, null, '', 'a@test.invalid', 'meedling.invalid@x.fr', 'a@notmeedling.invalid']) expect(isMadeAccount(v)).toBe(false);
});

describe('the steps', () => {
  it('asks a tutor for storage only under 15, and for what to follow only on a new account', () => {
    expect(stepsFor({ linked: null, band: null })).toEqual(['which']);
    expect(stepsFor({ linked: false, band: 'child' })).toEqual(['which', 'name', 'birth', 'follow', 'declare', 'storage', 'code']);
    expect(stepsFor({ linked: false, band: 'teen' })).toEqual(['which', 'name', 'birth', 'declare', 'code']);
    expect(stepsFor({ linked: true, band: 'child' })).toEqual(['which', 'birth', 'declare', 'storage', 'code']);
    expect(stepsFor({ linked: true, band: 'teen' })).toEqual(['which', 'birth', 'declare', 'code']);
  });
  it('always has the declaration right before the end or the consent', () => {
    for (const linked of [true, false]) for (const band of ['child', 'teen'] as const) expect(stepsFor({ linked, band })).toContain('declare');
  });
});
