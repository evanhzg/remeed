import { describe, expect, it } from 'vitest';
import { storeScope } from './circle';
import { addPerson, changePerson, isListShown, isShown, tagForShown, validShow, cleanPeople, cleanTag, countFor, livePeople, MAX_PEOPLE, mergePeople, nextColor, type People, reminderTag, removePerson, renameMain, retag, tagOf, tagsIn } from './people';
import { PERSON_PALETTE } from './personColors';
import { mergeItem } from './syncCore';

const T0 = 1_800_000_000_000;
const with1 = (name: string, id: string, at = T0, base: People | null = null) => addPerson(base, { name, kind: 'person' }, id, at)!;

describe('people', () => {
  it('adds people with a name, a free colour and a kind, up to 12', () => {
    let p = with1('Mamie', 'a');
    p = addPerson(p, { name: '  Filou ', kind: 'pet' }, 'b', T0)!;
    expect(livePeople(p).map((x) => [x.name, x.kind, x.color])).toEqual([['Mamie', 'person', PERSON_PALETTE[0]], ['Filou', 'pet', PERSON_PALETTE[1]]]);
    expect(addPerson(p, { name: '   ', kind: 'person' }, 'c', T0)).toBeNull();
    for (let i = 2; i < MAX_PEOPLE; i++) p = addPerson(p, { name: `P${i}`, kind: 'person' }, `x${i}`, T0)!;
    expect(livePeople(p)).toHaveLength(MAX_PEOPLE);
    expect(addPerson(p, { name: 'Une de trop', kind: 'person' }, 'z', T0)).toBeNull();
    expect(nextColor(null)).toBe(PERSON_PALETTE[0]);
  });

  it('keeps only valid records', () => {
    expect(cleanPeople(null)).toBeNull();
    expect(cleanPeople({ list: 'x' })).toBeNull();
    const p = cleanPeople({ main: { name: 'Noah', at: 3 }, list: [{ id: 'a', name: 'Mamie', color: 'red', kind: 'cat', at: 'x' }, { id: 'a', name: 'Twice' }, { id: '../x', name: 'Bad' }, { id: 'b', name: '' }, { id: 'c', name: '', removed: true, at: 4 }] });
    expect(p).toEqual({ main: { name: 'Noah', at: 3 }, list: [{ id: 'a', name: 'Mamie', color: PERSON_PALETTE[0], kind: 'person', at: 0 }, { id: 'c', name: '', color: PERSON_PALETTE[0], kind: 'person', at: 4, removed: true }] });
    expect(cleanTag({ id: 'a', name: 'Mamie', color: '#4f7cdb', extra: 1 })).toEqual({ id: 'a', name: 'Mamie', color: '#4f7cdb' });
    expect(cleanTag({ id: 'a', name: '' })).toBeUndefined();
  });

  it('two phones adding someone offline both end up with both', () => {
    const a = with1('Mamie', 'a', T0);
    const b = with1('Léo', 'b', T0 + 5);
    const ab = mergePeople(a, b)!;
    const ba = mergePeople(b, a)!;
    expect(livePeople(ab).map((x) => x.name).sort()).toEqual(['Léo', 'Mamie']);
    expect(livePeople(ba).map((x) => x.name).sort()).toEqual(['Léo', 'Mamie']);
  });

  it('a removal holds when the other phone merges, even with its older copy', () => {
    const both = mergePeople(with1('Mamie', 'a', T0), with1('Léo', 'b', T0))!;
    const onA = removePerson(both, 'a', T0 + 10);
    expect(livePeople(mergePeople(both, onA)).map((x) => x.name)).toEqual(['Léo']);
    expect(livePeople(mergePeople(onA, both)).map((x) => x.name)).toEqual(['Léo']);
    // A removal wins a tie.
    const sameTime = removePerson(both, 'a', T0);
    expect(livePeople(mergePeople(both, { ...sameTime, list: sameTime.list.map((x) => (x.id === 'a' ? { ...x, at: T0 } : x)) })).map((x) => x.name)).toEqual(['Léo']);
  });

  it('a guest with 2 people signing in to an account with 1 has all 3', () => {
    const guest = with1('Filou', 'g2', T0, with1('Mamie', 'g1', T0));
    const account = renameMain(with1('Papi', 'k1', T0 - 100), 'Noah', T0 - 50);
    const merged = mergePeople(guest, account)!;
    expect(livePeople(merged).map((x) => x.name).sort()).toEqual(['Filou', 'Mamie', 'Papi']);
    expect(merged.main.name).toBe('Noah');
    expect(mergePeople(null, account)).toBe(account);
  });

  it('nobody is dropped when two phones added past 12 between them; only adding stops', () => {
    let a: People | null = null;
    let b: People | null = null;
    for (let i = 0; i < 7; i++) {
      a = addPerson(a, { name: `A${i}`, kind: 'person' }, `a${i}`, T0);
      b = addPerson(b, { name: `B${i}`, kind: 'person' }, `b${i}`, T0);
    }
    const both = mergePeople(a, b)!;
    expect(livePeople(both)).toHaveLength(14);
    expect(addPerson(both, { name: 'Une de plus', kind: 'person' }, 'z', T0)).toBeNull();
  });

  it('the later change of one person wins', () => {
    const base = with1('Mamie', 'a', T0);
    const renamed = changePerson(base, 'a', { name: 'Mamy' }, T0 + 10);
    const recoloured = changePerson(base, 'a', { color: PERSON_PALETTE[3] }, T0 + 20);
    // Person by person: the later version of Mamie stands whole.
    expect(mergePeople(renamed, recoloured)!.list[0]).toMatchObject({ name: 'Mamie', color: PERSON_PALETTE[3] });
    expect(mergePeople(recoloured, renamed)!.list[0]).toMatchObject({ name: 'Mamie', color: PERSON_PALETTE[3] });
    expect(changePerson(base, 'a', { name: '  ' }, T0).list[0].name).toBe('Mamie');
  });
});

describe('tags on things', () => {
  const people = with1('Mamie', 'a', T0, with1('Noah', 'n', T0));
  const mamie = tagOf(people.list.find((x) => x.id === 'a')!);
  const items = [{ id: 'i1', name: 'Doliprane', for: mamie }, { id: 'i2', name: 'Insuline' }, { id: 'i3', name: 'Lait', for: { id: 'unknown', name: 'Lou', color: '#4f7cdb' } }];

  it('renaming or recolouring someone updates the copy on their things only', () => {
    const renamed = changePerson(people, 'a', { name: 'Granny', color: PERSON_PALETTE[5] }, T0 + 1);
    const out = retag(items, renamed)!;
    expect(out[0].for).toEqual({ id: 'a', name: 'Granny', color: PERSON_PALETTE[5] });
    expect(out[1]).toBe(items[1]);
    // Someone this phone doesn't know (yet): left as it is.
    expect(out[2]).toBe(items[2]);
    expect(retag(items, people)).toBeNull();
  });

  it('removing someone keeps their things, without the tag', () => {
    expect(countFor('a', items, [{ for: mamie }])).toBe(2);
    const out = retag(items, removePerson(people, 'a', T0 + 1))!;
    expect(out.map((x) => x.name)).toEqual(['Doliprane', 'Insuline', 'Lait']);
    expect(out[0]).not.toHaveProperty('for');
  });

  it('a reminder is for its own person, else for its stock item’s', () => {
    expect(reminderTag({ itemId: 'i1' }, items)).toEqual(mamie);
    expect(reminderTag({ itemId: 'i2' }, items)).toBeUndefined();
    expect(reminderTag({ itemId: 'i1', for: { id: 'n', name: 'Noah', color: '#000000' } }, items)?.name).toBe('Noah');
  });

  it('the tags used on a shared stock are the ones a member may pick, once each', () => {
    expect(tagsIn([...items, { for: mamie }]).map((t) => t.name)).toEqual(['Lou', 'Mamie']);
  });

  it('an older app editing a tagged item, and a stock merge, keep the tag', () => {
    const saved = JSON.parse(JSON.stringify(items[0])) as Record<string, unknown>;
    // The store's update as every version writes it: the patch over the item.
    const edited: Record<string, unknown> = { ...saved, ...{ name: 'Doliprane 1 g' } };
    expect(edited.for).toEqual(mamie);
    // Changed on two phones, one of which knows nothing of tags.
    expect(mergeItem(saved, { ...saved, qty: 3 }, { ...edited }).for).toEqual(mamie);
    expect(mergeItem({ ...saved, for: undefined }, { ...saved }, { ...saved, for: undefined, name: 'x' }).for).toEqual(mamie);
  });

  it('is never readable by the circle', () => {
    expect(storeScope('settings', 'people')).toBeNull();
  });
});

describe('the switch: whose things are shown', () => {
  const NOAH = { id: 'pnoah', name: 'Noah', color: PERSON_PALETTE[0] };
  const people: People = { main: { name: '', at: 0 }, list: [{ ...NOAH, kind: 'person', at: 1 }, { id: 'pgone', name: 'Léo', color: PERSON_PALETTE[1], kind: 'person', at: 2, removed: true }] };

  it('a choice stands while that person is there; otherwise everyone', () => {
    expect(validShow('pnoah', people)).toBe('pnoah');
    expect(validShow('main', people)).toBe('main');
    expect(validShow('pgone', people)).toBe('all');
    expect(validShow('pnoah', null)).toBe('all');
    expect(validShow(undefined, people)).toBe('all');
  });

  it('"main" is what has no name; a person, what has theirs', () => {
    expect(isShown('all', NOAH)).toBe(true);
    expect(isShown('main', undefined)).toBe(true);
    expect(isShown('main', NOAH)).toBe(false);
    expect(isShown('pnoah', NOAH)).toBe(true);
    expect(isShown('pnoah', undefined)).toBe(false);
  });

  it('a new thing is for the person shown, else nobody named', () => {
    expect(tagForShown('pnoah', people)).toEqual(NOAH);
    expect(tagForShown('main', people)).toBeUndefined();
    expect(tagForShown('all', people)).toBeUndefined();
  });

  it('the Pharmacie and Courses lists with no name stay under any choice; a person\'s own lists filter', () => {
    expect(isListShown('pnoah', { kind: 'pharmacy' })).toBe(true);
    expect(isListShown('pnoah', { kind: 'groceries' })).toBe(true);
    expect(isListShown('pnoah', { kind: 'todo' })).toBe(false);
    expect(isListShown('main', { kind: 'groceries', for: NOAH })).toBe(false);
    expect(isListShown('pnoah', { kind: 'groceries', for: { id: 'other' } })).toBe(false);
  });
});

describe('a person\'s emergency card', () => {
  const base = { main: { name: '', at: 0 }, list: [] };
  const card = { name: 'Mamie', allergies: 'Pénicilline', blood: 'O+', meds: ['d'], people: [{ name: 'Paul', phone: '0600000000' }] };

  it('is kept with them, and a pet\'s has no blood group', () => {
    const p = cleanPeople({ ...base, list: [{ id: 'pm', name: 'Mamie', color: PERSON_PALETTE[0], kind: 'person', at: 1, card }, { id: 'pf', name: 'Filou', color: PERSON_PALETTE[1], kind: 'pet', at: 1, card: { ...card, name: 'Filou' } }] })!;
    expect(p.list[0].card).toMatchObject({ allergies: 'Pénicilline', blood: 'O+', meds: ['d'] });
    expect(p.list[1].card?.blood).toBeUndefined();
    expect(p.list[1].card?.name).toBe('Filou');
  });

  it('a blank one is not kept', () => {
    const p = cleanPeople({ ...base, list: [{ id: 'pm', name: 'Mamie', color: PERSON_PALETTE[0], kind: 'person', at: 1, card: { meds: [], people: [] } }] })!;
    expect(p.list[0].card).toBeUndefined();
  });

  it('an older app\'s copy without the card, at the same time, doesn\'t take it away', () => {
    const mine = cleanPeople({ ...base, list: [{ id: 'pm', name: 'Mamie', color: PERSON_PALETTE[0], kind: 'person', at: 5, card }] })!;
    const stripped = cleanPeople({ ...base, list: [{ id: 'pm', name: 'Mamie', color: PERSON_PALETTE[0], kind: 'person', at: 5 }] })!;
    expect(mergePeople(stripped, mine)!.list[0].card).toBeDefined();
    expect(mergePeople(mine, stripped)!.list[0].card).toBeDefined();
  });

  it('changing it is a change of the person', () => {
    const p = cleanPeople({ ...base, list: [{ id: 'pm', name: 'Mamie', color: PERSON_PALETTE[0], kind: 'person', at: 5 }] })!;
    const next = changePerson(p, 'pm', { card: { ...card, meds: [] } }, 10);
    expect(next.list[0]).toMatchObject({ at: 10, card: { allergies: 'Pénicilline' } });
  });
});

