import { describe, expect, it } from 'vitest';
import { storeScope } from './circle';
import { cleanPeople, mergePeople } from './people';
import { cardsOnPeople, cleanCards, mergeCards, setCard } from './peopleCards';

const card = { name: 'Mamie', allergies: 'Pénicilline', blood: 'O+', meds: ['d'], people: [{ name: 'Paul', phone: '0600000000' }] };

describe('the cards of the people looked after (settings/people-cards)', () => {
  it('are private: the circle never reads them', () => {
    expect(storeScope('settings', 'people-cards')).toBeNull();
  });

  it('merge card by card, the later change winning', () => {
    const a = { pm: { card, at: 5 }, pl: { card: { ...card, name: 'Léo' }, at: 1 } };
    const b = { pm: { card: { ...card, allergies: 'Aucune' }, at: 9 }, pf: { card: { ...card, name: 'Filou' }, at: 2 } };
    const both = mergeCards(a, b);
    expect(Object.keys(both).sort()).toEqual(['pf', 'pl', 'pm']);
    expect(both.pm.card.allergies).toBe('Aucune');
    expect(mergeCards(b, a).pm.card.allergies).toBe('Aucune');
  });

  it('a pet\'s card keeps no blood group; saving is a later change', () => {
    const cards = setCard({ pf: { card, at: 50 } }, 'pf', card, true, 10);
    expect(cards.pf.card.blood).toBeUndefined();
    expect(cards.pf.at).toBe(51);
  });

  it('only what is a card is kept', () => {
    expect(cleanCards({ pm: { card, at: 3 }, 'not an id!': { card, at: 1 }, px: 'nope', toString: { card, at: 1 } })).toEqual({ pm: { card: expect.objectContaining({ allergies: 'Pénicilline' }), at: 3 }, toString: { card: expect.anything(), at: 1 } });
    expect(cleanCards(null)).toEqual({});
    // An id that is also an object's own word is a card like any other.
    expect(mergeCards({}, { toString: { card, at: 1 } }).toString).toEqual({ card, at: 1 });
  });

  it('an older app\'s write of settings/people, with only the fields it knows, leaves the cards where they are', () => {
    const before = cleanPeople({ main: { name: '', at: 0 }, list: [{ id: 'pm', name: 'Mamie', color: '#4f7cdb', kind: 'person', at: 5 }] });
    // Renamed on the older app: a later `at`, and nothing but what it knows.
    const older = cleanPeople({ main: { name: '', at: 0 }, list: [{ id: 'pm', name: 'Mamy', color: '#4f7cdb', kind: 'person', at: 9 }] });
    const merged = mergePeople(before, older)!;
    expect(merged.list[0].name).toBe('Mamy');
    expect(cardsOnPeople(older)).toEqual({});
    // The card was never on that record: settings/people-cards still has it.
    expect(mergeCards({ pm: { card, at: 5 } }, cardsOnPeople(older)).pm.card.allergies).toBe('Pénicilline');
  });

  it('cards that a first build put on the people are taken out of there', () => {
    const moved = cardsOnPeople({ list: [{ id: 'pm', name: 'Mamie', kind: 'person', at: 4, card }, { id: 'pf', name: 'Filou', kind: 'pet', at: 2, card }, { id: 'pl', name: 'Léo', at: 1 }] });
    expect(Object.keys(moved).sort()).toEqual(['pf', 'pm']);
    expect(moved.pm).toMatchObject({ at: 4, card: { allergies: 'Pénicilline', blood: 'O+' } });
    expect(moved.pf.card.blood).toBeUndefined();
  });
});
