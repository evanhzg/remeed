import { describe, expect, it } from 'vitest';
import { idsToRead, listPeople, type ListPeopleInput } from './listPeople';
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
  it('on a member’s phone, names who does each chore and who takes turns, in the same colours as on the owner’s', () => {
    const ANA = 'u-ana';
    const profiles = { ...base.profiles, [ANA]: { name: 'Ana Silva', color: null } };
    const owners = listPeople({ ...base, profiles, members: [MANON, ZOE, ANA] });
    // Manon sees Lucas's list: Zoé was given a chore she never ticked, Ana only takes turns.
    const manons = listPeople({ ...base, profiles, viewer: MANON, entries: [{ assignee: ZOE }], extra: [ANA, '~Mamie'] });
    expect([manons.other(ZOE)?.name, manons.other(ANA)?.name]).toEqual(['Zoé', 'Ana']);
    expect([manons.other(ZOE)?.color, manons.other(ANA)?.color]).toEqual([owners.other(ZOE)?.color, owners.other(ANA)?.color]);
    expect(manons.other(ZOE)?.color).not.toBe(manons.other(ANA)?.color);
  });

  it('reads the profiles of who does each chore and who takes turns, not only of who added or ticked', () => {
    expect(idsToRead(LUCAS, [], [{ addedBy: LUCAS }, { assignee: ZOE }, { assignee: 'me' }, { doneBy: MANON }], ['u-ana', '~Mamie'])).toEqual(['u-ana', LUCAS, MANON, ZOE]);
  });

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
