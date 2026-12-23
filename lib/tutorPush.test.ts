import { describe, expect, it } from 'vitest';
import { newsLine, type NewsKind, openShares, tutorPush } from './tutorPush';

const KINDS: NewsKind[] = ['joined', 'left', 'opened', 'code', 'code_all', 'consent_yes', 'consent_no', 'delete_asked', 'delete_cancelled', 'deleted'];
const n = (kind: NewsKind, mine = false, o: object = {}) => ({ id: 7, user_id: 'u', mine, kind, minor: 'Léa', actor: 'Alex', ...o });

describe('what a tutor or a Meedling is told', () => {
  it('has words for everything, in both languages, for both', () => {
    for (const lang of ['fr', 'en'] as const)
      for (const k of KINDS)
        for (const mine of [true, false]) {
          const p = tutorPush(n(k, mine), lang);
          expect(p.body.length).toBeGreaterThan(10);
          expect(p.body).not.toMatch(/undefined|null/);
          expect(p).toMatchObject({ key: 'tutor:7', url: '/tutors' });
        }
  });
  it('says nothing of anyone\'s health on a lock screen', () => {
    for (const lang of ['fr', 'en'] as const) for (const k of KINDS) for (const mine of [true, false]) expect(tutorPush(n(k, mine), lang).body).not.toMatch(/diab|glyc|insul|gluco|santé|health|medic|médic/i);
  });
  it('speaks to the child, and names the child to a tutor', () => {
    expect(newsLine(n('joined', true), 'fr')).toBe('Alex est maintenant ton Meed Tutor.');
    expect(newsLine(n('joined'), 'fr')).toBe('Alex est maintenant Meed Tutor de Léa.');
  });
  it('still reads when a name is missing', () => {
    expect(newsLine(n('left', false, { actor: '', minor: '' }), 'fr')).toBe("Quelqu'un n'est plus Meed Tutor de votre enfant.");
  });
});

it('leaves the shares that ended out, and only those', () => {
  const s = (owner_id: string, member_id: string) => ({ owner_id, member_id });
  const all = [s('a', 'b'), s('b', 'a'), s('a', 'c')];
  expect(openShares(all, [])).toBe(all);
  expect(openShares(all, [s('a', 'b')])).toEqual([s('b', 'a'), s('a', 'c')]);
});
