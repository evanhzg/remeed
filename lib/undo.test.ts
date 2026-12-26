import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from './predict';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
const { isFr } = await import('./i18n');
const { useStore } = await import('./store');
const { useReminders } = await import('./remindersStore');
const { useLists } = await import('./listsStore');
const { useModes } = await import('./modesStore');
const { useCare } = await import('./careStore');
const { useToast } = await import('./toast');
const { useVisits } = await import('./visitsStore');
const { MAX_QUESTIONS } = await import('./visits');
const { setActor } = await import('./actor');
const { addUsual, putAllBack, changeItem, removeQuestion, clearTicked, deleteEntry, deleteItem, deleteResult, deleteTrip, removeSub, stepStock } = await import('./undo');

const DAY = 86_400_000;
const item = (id: string, qty: number, extra: Partial<Item> = {}): Item => ({ id, name: id, icon: 'cube', unit: 'u', qty, minQty: 1, leadDays: 7, createdAt: 1, type: 'supply', ...extra });
const one = () => useStore.getState().items[0];
const moves = () => useStore.getState().moves;
const toast = () => useToast.getState().toast!;
const undo = () => {
  toast().onUndo();
  useToast.getState().hide();
};

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-24T12:00:00Z') });
  await useStore.persist.rehydrate();
  useStore.setState({ items: [item('a', 3)], moves: [] });
  useReminders.setState({ reminders: [] });
  useToast.getState().hide();
});
afterEach(() => vi.useRealTimers());

describe('stock steps', () => {
  it('add up quick taps into one undo', () => {
    for (let i = 0; i < 3; i++) stepStock('a', -1);
    expect([one().qty, toast().text]).toEqual([0, isFr ? 'a : −3 u' : 'a: −3 u']);
    undo();
    expect([one().qty, moves()]).toEqual([3, []]);
  });

  it('give back only what was there', () => {
    useStore.setState({ items: [item('a', 1)] });
    stepStock('a', -1);
    stepStock('a', -1);
    undo();
    expect([one().qty, moves()]).toEqual([1, []]);
  });

  it('keep another item apart', () => {
    useStore.setState({ items: [item('a', 3), item('b', 3)] });
    stepStock('a', -1);
    stepStock('b', 10);
    undo();
    expect(useStore.getState().items.map((i) => i.qty)).toEqual([2, 3]);
  });
});

describe('a change', () => {
  const sensor = () => item('a', 3, { type: 'sensor', changeEveryDays: 10, lastChangedAt: 1000, details: { sites: ['armL'] } });

  it('is undone with its date and site, however many taps', () => {
    useStore.setState({ items: [sensor()] });
    changeItem('a', { site: 'armR' });
    vi.advanceTimersByTime(100);
    changeItem('a', { site: 'armL' });
    vi.advanceTimersByTime(100);
    changeItem('a', { site: 'armR' });
    expect(one().qty).toBe(0);
    undo();
    expect([one().qty, one().lastChangedAt, one().details?.sites, moves()]).toEqual([3, 1000, ['armL'], []]);
  });

  it('can be moved to yesterday, then still undone', () => {
    useStore.setState({ items: [sensor()] });
    changeItem('a', { site: 'armR' });
    const undoIt = toast().onUndo;
    toast().extra!.onPress();
    expect([one().lastChangedAt, moves()[0].at]).toEqual([Date.now() - DAY, Date.now() - DAY]);
    undoIt();
    expect([one().qty, one().lastChangedAt]).toEqual([3, 1000]);
  });

  it('removed from the history under a later one leaves the later date, which then goes back past it', () => {
    useStore.setState({ items: [sensor()] });
    const first = useStore.getState().markChanged('a', { at: 2000 });
    const second = useStore.getState().markChanged('a', { at: 3000 });
    useStore.getState().undoMoves([first]);
    expect([one().qty, one().lastChangedAt]).toEqual([2, 3000]);
    useStore.getState().undoMoves([second]);
    expect([one().qty, one().lastChangedAt]).toEqual([3, 1000]);
  });

  it('keeps its own undo apart from the steps around it', () => {
    useStore.setState({ items: [sensor()] });
    stepStock('a', -1);
    changeItem('a');
    expect(toast().extra).toBeDefined();
    stepStock('a', 1);
    expect(toast().text).toContain('+1');
    undo();
    expect([one().qty, one().lastChangedAt !== 1000, moves().length]).toEqual([1, true, 2]);
  });

  it('can’t be moved past the change before or after it', () => {
    useStore.setState({ items: [sensor()] });
    const first = useStore.getState().markChanged('a', { at: 2000 });
    const second = useStore.getState().markChanged('a', { at: 5000 });
    useStore.getState().redate(second, 1500);
    expect([one().lastChangedAt, moves()[0].id]).toEqual([2001, second]);
    useStore.getState().redate(first, 9000);
    expect([one().lastChangedAt, moves()[1].at]).toEqual([2001, 2000]);
  });

  it('offers "yesterday" only when the change before is older than that', () => {
    useStore.setState({ items: [sensor()] });
    useStore.getState().markChanged('a', { at: Date.now() - 2 * DAY });
    changeItem('a');
    expect(toast().extra).toBeDefined();
    useToast.getState().hide();
    changeItem('a');
    expect(toast().extra).toBeUndefined();
  });

  it('recorded before this can still be re-dated, and only gives the quantity back when undone', () => {
    useStore.setState({ items: [item('a', 2, { type: 'sensor', lastChangedAt: 2000 })], moves: [{ id: 'm', itemId: 'a', delta: -1, reason: 'change', at: 2000 }] });
    useStore.getState().redate('m', 1500);
    expect([one().lastChangedAt, moves()[0].at]).toEqual([1500, 1500]);
    useStore.getState().undoMoves(['m']);
    expect([one().qty, one().lastChangedAt]).toEqual([3, 1500]);
  });

  it('gives an insulin its opening date back', () => {
    useStore.setState({ items: [item('a', 3, { type: 'insulin', details: { openedAt: 500 } })] });
    changeItem('a');
    undo();
    expect([one().details?.openedAt, one().lastChangedAt, one().qty]).toEqual([500, undefined, 3]);
  });
});

describe('deletes', () => {
  it('bring an item back with its history and reminders', () => {
    useReminders.setState({ reminders: [{ id: 'r', kind: 'change', title: 'x', itemId: 'a', enabled: true }, { id: 's', kind: 'change', title: 'y', itemId: 'other', enabled: true }] });
    stepStock('a', -1);
    deleteItem('a');
    expect([useStore.getState().items, moves(), useReminders.getState().reminders.map((r) => r.id)]).toEqual([[], [], ['s']]);
    undo();
    expect([one().qty, moves().length, useReminders.getState().reminders.map((r) => r.id)]).toEqual([2, 1, ['s', 'r']]);
  });

  it('bring back an entry, the ticked ones, and a sub-category', () => {
    useLists.setState({ lists: [{ id: 'l', name: 'L', kind: 'groceries', createdAt: 1, updatedAt: 1, cats: [{ name: 'C', subs: ['S'] }] }], entries: [] });
    const add = useLists.getState().add;
    const [milk, bread] = [add('l', 'milk')!, add('l', 'bread')!];
    const texts = () => useLists.getState().entries.map((e) => e.text).sort();
    useLists.getState().edit(milk, { cat: 'C', sub: 'S' });
    removeSub('l', 'C', 'S');
    undo();
    expect([useLists.getState().lists[0].cats, useLists.getState().entries.find((e) => e.id === milk)?.sub]).toEqual([[{ name: 'C', subs: ['S'] }], 'S']);
    deleteEntry(milk);
    expect(texts()).toEqual(['Bread']);
    undo();
    expect(texts()).toEqual(['Bread', 'Milk']);
    useLists.getState().tick(bread);
    useLists.getState().tick(milk);
    clearTicked('l');
    expect(texts()).toEqual([]);
    undo();
    expect(texts()).toEqual(['Bread', 'Milk']);
  });

  it('put only the removed sub-category back, beside one added since', () => {
    useLists.setState({ lists: [{ id: 'l', name: 'L', kind: 'groceries', createdAt: 1, updatedAt: 1, cats: [{ name: 'C', subs: ['S', 'T'] }] }], entries: [] });
    removeSub('l', 'C', 'S');
    useLists.getState().addSub('l', 'C', 'U');
    undo();
    expect(useLists.getState().lists[0].cats).toEqual([{ name: 'C', subs: ['S', 'T', 'U'] }]);
  });

  it('put a visit question back in its place, never over the limit', () => {
    const ask = Array.from({ length: MAX_QUESTIONS }, (_, i) => ({ id: `q${i}`, text: `${i}` }));
    const visit = { id: 'v', reminderId: 'r', title: 'Dr', day: '2027-01-02', ask };
    const saved = () => useVisits.getState().visits!.find((v) => v.id === 'v')!;
    useVisits.getState().save(visit);
    removeQuestion(saved(), 'q1');
    undo();
    expect(saved().ask.map((q) => q.id)).toEqual(ask.map((q) => q.id));
    removeQuestion(saved(), 'q1');
    useVisits.getState().save({ ...saved(), ask: [...saved().ask, { id: 'new', text: 'n' }] });
    undo();
    expect(saved().ask).toHaveLength(MAX_QUESTIONS);
  });

  it('bring back a trip and a result', () => {
    const id = useModes.getState().saveTrip({ name: 'Rome', from: '2027-01-01', to: '2027-01-03', margin: 2 });
    deleteTrip(id);
    undo();
    expect(useModes.getState().modes?.trips.map((t) => t.name)).toEqual(['Rome']);
    useCare.setState({ tracks: [] });
    useCare.getState().addTest({ kind: 'phq9', at: '2026-12-01T10:00:00.000Z', answers: [0, 0, 0, 0, 0, 0, 0, 0, 0] });
    const before = useCare.getState().tracks;
    deleteResult(before[0].id);
    undo();
    expect(useCare.getState().tracks).toEqual(before);
  });
});

describe('reusing a list', () => {
  const list = (kind: 'groceries' | 'todo' = 'groceries') => useLists.setState({ lists: [{ id: 'l', name: 'L', kind, createdAt: 1, updatedAt: 1 }], entries: [], history: {}, cleared: {} });
  const rows = () => useLists.getState().entries.map((e) => [e.text, e.done, !!e.home]).sort();
  const src = () => ({ list: useLists.getState().lists[0], putAllBack: () => useLists.getState().putAllBack('l'), addMany: (t: string[], cat?: string) => useLists.getState().addMany('l', t, cat) });
  afterEach(() => setActor(null));

  it('puts every ticked entry back with one undo, at home staying at home', () => {
    list();
    const add = useLists.getState().add;
    const ids = ['milk', 'bread', 'eggs', 'jam'].map((t) => add('l', t)!);
    useLists.getState().toggleHome(ids[3]);
    for (const id of ids.slice(0, 3)) useLists.getState().tick(id);
    putAllBack(src());
    expect(rows()).toEqual([['Bread', false, false], ['Eggs', false, false], ['Jam', false, true], ['Milk', false, false]]);
    expect(toast().text).toBe(isFr ? '3 articles remis à prendre' : '3 items back to get');
    undo();
    expect(rows()).toEqual([['Bread', true, false], ['Eggs', true, false], ['Jam', false, true], ['Milk', true, false]]);
  });

  it('says "to do" on a task list, and nothing when nothing is ticked', () => {
    list('todo');
    useLists.getState().tick(useLists.getState().add('l', 'Call')!);
    putAllBack(src());
    expect(toast().text).toBe(isFr ? '1 tâche remise à faire' : '1 task back to do');
    useToast.getState().hide();
    putAllBack(src());
    expect(useToast.getState().toast).toBeNull();
  });

  it('remembers what "Clear ticked" took away, for "See all"', () => {
    list();
    const add = useLists.getState().add;
    for (const t of ['milk', 'bread']) useLists.getState().tick(add('l', t)!);
    add('l', 'jam');
    clearTicked('l');
    expect(useLists.getState().cleared?.l?.sort()).toEqual(['Bread', 'Milk']);
    // Clearing nothing keeps what was cleared before.
    clearTicked('l');
    expect(useLists.getState().cleared?.l?.sort()).toEqual(['Bread', 'Milk']);
  });

  it('adds the picked usual items in one tap, with one undo', () => {
    list();
    addUsual(src(), ['Milk', 'Bread', 'Eggs']);
    expect(rows().map((r) => r[0])).toEqual(['Bread', 'Eggs', 'Milk']);
    expect(toast().text).toBe(isFr ? '3 articles ajoutés' : '3 items added');
    undo();
    expect(rows()).toEqual([]);
  });

  it('forgets a restock when putting all back, and brings it back with the undo', () => {
    list('pharmacy' as never);
    const id = useLists.getState().add('l', 'Bandelettes')!;
    useLists.getState().tick(id);
    useLists.getState().restocked(id);
    const at = useLists.getState().entries[0].restockedAt;
    putAllBack(src());
    expect(useLists.getState().entries[0].restockedAt).toBeUndefined();
    undo();
    expect(useLists.getState().entries[0]).toMatchObject({ done: true, restockedAt: at });
  });

  it('adds the usual items in the category on screen', () => {
    useLists.setState({ lists: [{ id: 'l', name: 'L', kind: 'groceries', createdAt: 1, updatedAt: 1, cats: [{ name: 'Marché' }] }], entries: [], history: {}, cleared: {} });
    addUsual(src(), ['Pommes'], 'Marché');
    expect(useLists.getState().entries[0].cat).toBe('Marché');
  });

  it('forgets what was cleared once "Clear ticked" is undone', () => {
    list();
    useLists.setState({ cleared: { l: ['Jam'] } });
    useLists.getState().tick(useLists.getState().add('l', 'milk')!);
    clearTicked('l');
    expect(useLists.getState().cleared?.l).toEqual(['Milk']);
    undo();
    expect(useLists.getState().cleared?.l).toEqual(['Jam']);
  });

  it('notes who ticked an entry, and forgets it once put back', () => {
    list();
    setActor('u-lucas');
    const id = useLists.getState().add('l', 'milk')!;
    useLists.getState().tick(id);
    expect(useLists.getState().entries[0].doneBy).toBe('u-lucas');
    useLists.getState().putBack(id);
    expect(useLists.getState().entries[0].doneBy).toBeUndefined();
  });
});
