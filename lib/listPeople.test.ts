import { describe, expect, it } from 'vitest';
import { listPeople, type ListPeopleInput } from './listPeople';
import { assignColors, PERSON_PALETTE } from './personColors';

const LUCAS = 'u-lucas';
const MANON = 'u-manon';
const ZOE = 'u-zoe';
const base: ListPeopleInput = {
  owner: LUCAS,
  viewer: LUCAS,
  members: [],
  profiles: { [LUCAS]: { name: 'Lucas Martin', color: null }, [MANON]: { name: 'Manon Petit', color: null }, [ZOE]: { name: 'Zoé', color: '#2f9ba3' } },
  entries: [],
  someone: 'someone',
};

describe('who sees a list, and who did what', () => {
  it('shows nothing on a list nobody else sees', () => {
    const p = listPeople({ ...base, entries: [{ addedBy: MANON, doneBy: MANON }] });
    expect([p.active, p.members, p.other(MANON)]).toEqual([false, [], undefined]);
  });

  it('names the people it is shared with, by first name, in order', () => {
    const p = listPeople({ ...base, members: [ZOE, MANON, MANON] });
    expect(p.active).toBe(true);
    expect(p.members.map((m) => m.name)).toEqual(['Manon', 'Zoé']);
  });

  it("never names the viewer: one's own entries and ticks say no name", () => {
    const p = listPeople({ ...base, members: [MANON] });
    expect(p.other(LUCAS)).toBeUndefined();
    // Written signed out, or before signing in: the owner's own.
    expect(p.other('me')).toBeUndefined();
    expect(p.other(undefined)).toBeUndefined();
    expect(p.other(MANON)?.name).toBe('Manon');
  });

  it('on a list shared with me, names its owner and others, never me', () => {
    const p = listPeople({ ...base, viewer: MANON, entries: [{ doneBy: 'me' }] });
    expect(p.active).toBe(true);
    expect(p.members).toEqual([]);
    expect(p.other('me')?.name).toBe('Lucas');
    expect(p.other(MANON)).toBeUndefined();
  });

  it('says "someone" for whoever left, never an id', () => {
    const p = listPeople({ ...base, members: [MANON] });
    expect(p.other('u-gone')).toEqual({ id: 'u-gone', name: 'someone', color: expect.any(String) });
  });

  it('prefers my word for them, and uses the same colours as shared goals', () => {
    const p = listPeople({ ...base, members: [MANON, ZOE], nicknames: { [MANON]: 'Maman' }, myColor: '#d4577a' });
    expect(p.other(MANON)?.name).toBe('Maman');
    const goals = assignColors(LUCAS, [{ id: LUCAS, pref: '#d4577a' }, { id: MANON }, { id: ZOE, pref: '#2f9ba3' }], PERSON_PALETTE);
    expect([p.other(MANON)?.color, p.other(ZOE)?.color]).toEqual([goals[MANON], goals[ZOE]]);
  });
});
