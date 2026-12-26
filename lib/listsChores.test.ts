process.env.TZ = 'Europe/Paris';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { List, ListItem } from './lists';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
const { useLists } = await import('./listsStore');
const { periodIndex, whoNow } = await import('./chores');

const list = (more: Partial<List> = {}): List => ({ id: 'l', name: 'Maison', kind: 'todo', createdAt: 1, updatedAt: 1, ...more });
const entry = (id: string, more: Partial<ListItem> = {}): ListItem => ({ id, listId: 'l', text: id, done: false, createdAt: 1, updatedAt: 1, ...more });
const MONDAYS = { every: 'week', day: 1 } as const;
const get = (id: string) => useLists.getState().entries.find((e) => e.id === id)!;
const theList = () => useLists.getState().lists.find((l) => l.id === 'l')!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 0, 5, 9));
});
afterEach(() => vi.useRealTimers());

describe('chores in the lists store', () => {
  it('an app editing an entry or a list keeps doneBy, who does it, repeat and turns, and fields it doesn’t know (V13)', () => {
    const rota = { people: ['u-zoe', 'u-manon'], from: 2900 };
    useLists.setState({
      lists: [{ ...list({ repeat: MONDAYS, rota }), later: 'kept' } as List],
      entries: [{ ...entry('bath', { done: true, doneAt: 5, doneBy: 'u-zoe', assignee: 'u-zoe' }), later: 'kept' } as ListItem, entry('call', { assigneeName: 'Mamie' })],
    });
    useLists.getState().edit('bath', { text: 'Salle de bain' });
    useLists.getState().edit('call', { note: 'le soir' });
    useLists.getState().renameList('l', 'Chez nous');
    expect(get('bath')).toMatchObject({ text: 'Salle de bain', doneBy: 'u-zoe', assignee: 'u-zoe', later: 'kept' });
    expect(get('call')).toMatchObject({ assigneeName: 'Mamie', note: 'le soir' });
    expect(theList()).toMatchObject({ name: 'Chez nous', repeat: MONDAYS, rota, later: 'kept' });
  });

  it('gives a chore to someone, to a typed name, or to nobody', () => {
    useLists.setState({ lists: [list()], entries: [entry('bath')] });
    useLists.getState().assign('bath', '~Mamie');
    expect(get('bath')).toMatchObject({ assigneeName: 'Mamie', assignee: undefined });
    useLists.getState().assign('bath', 'u-zoe');
    expect(get('bath')).toMatchObject({ assignee: 'u-zoe', assigneeName: undefined });
    useLists.getState().assign('bath', undefined);
    expect([get('bath').assignee, get('bath').assigneeName]).toEqual([undefined, undefined]);
  });

  it('turns start from this week; a new order keeps who does each chore this week (V12)', () => {
    useLists.setState({ lists: [list({ repeat: MONDAYS })], entries: [entry('bath', { assignee: 'u-zoe' }), entry('dishes', { assignee: 'u-manon' })] });
    useLists.getState().setRota('l', ['u-zoe', 'u-manon', 'u-lucas']);
    expect(theList().rota).toEqual({ people: ['u-zoe', 'u-manon', 'u-lucas'], from: periodIndex(MONDAYS, Date.now()) });
    vi.setSystemTime(new Date(2027, 0, 12, 9));
    expect(['bath', 'dishes'].map((id) => whoNow(theList(), get(id), Date.now()))).toEqual(['u-manon', 'u-lucas']);
    useLists.getState().setRota('l', ['u-lucas', 'u-manon', 'u-zoe']);
    expect(['bath', 'dishes'].map((id) => whoNow(theList(), get(id), Date.now()))).toEqual(['u-manon', 'u-lucas']);
    vi.setSystemTime(new Date(2027, 0, 19, 9));
    expect(['bath', 'dishes'].map((id) => whoNow(theList(), get(id), Date.now()))).toEqual(['u-zoe', 'u-manon']);
  });

  it('stopping the repeat stops the turns, and each chore keeps who does it this week', () => {
    useLists.setState({ lists: [list({ repeat: MONDAYS })], entries: [entry('bath', { assignee: 'u-zoe' })] });
    useLists.getState().setRota('l', ['u-zoe', 'u-manon']);
    vi.setSystemTime(new Date(2027, 0, 12, 9));
    useLists.getState().setRepeat('l', undefined);
    expect([theList().repeat, theList().rota, get('bath').assignee]).toEqual([undefined, undefined, 'u-manon']);
  });

  it('on a list that starts over, Clear ticked and Put all back leave what is already to do again', () => {
    const lastWeek = new Date(2027, 0, 1, 9).getTime();
    const today = new Date(2027, 0, 5, 8).getTime();
    useLists.setState({ lists: [list({ repeat: MONDAYS })], entries: [entry('old', { done: true, doneAt: lastWeek }), entry('new', { done: true, doneAt: today })] });
    expect(useLists.getState().putAllBack('l').count).toBe(1);
    expect(get('old').done).toBe(true);
    useLists.getState().tick('new');
    useLists.getState().clearDone('l');
    expect(useLists.getState().entries.map((e) => e.id)).toEqual(['old']);
  });

  it('choosing the repeat a list already has writes nothing', () => {
    useLists.setState({ lists: [list({ repeat: MONDAYS, updatedAt: 7 })], entries: [entry('bath', { assignee: 'u-zoe' })] });
    const before = useLists.getState();
    useLists.getState().setRepeat('l', { every: 'week', day: 1 });
    expect([theList().updatedAt, useLists.getState().entries]).toEqual([7, before.entries]);
  });

  it('changing the day keeps the turns, counted from this week', () => {
    useLists.setState({ lists: [list({ repeat: MONDAYS })], entries: [entry('bath', { assignee: 'u-zoe' })] });
    useLists.getState().setRota('l', ['u-zoe', 'u-manon']);
    vi.setSystemTime(new Date(2027, 0, 12, 9));
    useLists.getState().setRepeat('l', { every: 'week', day: 6 });
    expect(theList().rota?.people).toEqual(['u-zoe', 'u-manon']);
    expect(whoNow(theList(), get('bath'), Date.now())).toBe('u-manon');
  });
});
