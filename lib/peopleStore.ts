import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useLists } from './listsStore';
import { cardsOnPeople } from './peopleCards';
import { usePeopleCards } from './peopleCardsStore';
import { addPerson, changePerson, cleanPeople, livePeople, mergePeople, type People, type Person, removePerson, renameMain, retag, tagOf } from './people';
import { useReminders } from './remindersStore';
import { useStore } from './store';

type State = {
  /** Null until someone is added or the main person renamed: nothing to sync before that. */
  people: People | null;
  /** The new person's id, or null when the name is empty or the list full. */
  add: (v: { name: string; kind: Person['kind']; color?: string }) => string | null;
  change: (id: string, patch: Partial<Pick<Person, 'name' | 'color' | 'kind' | 'conditions'>>) => void;
  /** Their things stay, without the tag. */
  remove: (id: string) => void;
  renameMain: (name: string) => void;
  /** Undoes a removal: the person, and their tag on the things that had it. */
  restore: (person: Person, ids: { items: string[]; reminders: string[]; lists: string[] }) => void;
};

/** Set while reading: cards were found on the people and moved. */
let movedCards = false;

const uid = () => `p${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36)}`;

/** The tags on this device's things follow the people: a new name or colour, or no tag once removed. */
export function retagAll(people: People | null) {
  const items = retag(useStore.getState().items, people);
  if (items) useStore.setState({ items });
  const reminders = retag(useReminders.getState().reminders, people);
  if (reminders) useReminders.setState({ reminders });
  const now = Date.now();
  const lists = retag(useLists.getState().lists, people);
  if (lists) useLists.setState({ lists: lists.map((l, i) => (l === useLists.getState().lists[i] ? l : { ...l, updatedAt: Math.max(now, l.updatedAt + 1) })) });
}

/** The people looked after: synced as settings/people (lib/sync.ts), never shared with the circle. */
export const usePeople = create<State>()(
  persist(
    (set, get) => ({
      people: null,
      add: (v) => {
        const id = uid();
        const people = addPerson(get().people, v, id, Date.now());
        if (!people) return null;
        set({ people });
        return id;
      },
      change: (id, patch) => {
        const cur = get().people;
        if (!cur) return;
        const people = changePerson(cur, id, patch, Date.now());
        set({ people });
        retagAll(people);
      },
      remove: (id) => {
        const cur = get().people;
        if (!cur) return;
        const people = removePerson(cur, id, Date.now());
        set({ people });
        retagAll(people);
      },
      renameMain: (name) => set({ people: renameMain(get().people, name, Date.now()) }),
      restore: (person, ids) => {
        const cur = get().people;
        if (!cur) return;
        const now = Date.now();
        const back = { ...person, removed: undefined, at: Math.max(now, ...cur.list.filter((x) => x.id === person.id).map((x) => x.at + 1)) };
        const { removed: _, ...live } = back;
        set({ people: { ...cur, list: cur.list.map((x) => (x.id === person.id ? live : x)) } });
        const tag = tagOf(live);
        const put = <T extends { id: string; for?: unknown }>(list: T[], keep: string[]) => list.map((x) => (keep.includes(x.id) && !x.for ? { ...x, for: tag } : x));
        useStore.setState({ items: put(useStore.getState().items, ids.items) });
        useReminders.setState({ reminders: put(useReminders.getState().reminders, ids.reminders) });
        useLists.setState({ lists: put(useLists.getState().lists, ids.lists).map((l) => (ids.lists.includes(l.id) ? { ...l, updatedAt: Math.max(now, l.updatedAt + 1) } : l)) });
      },
    }),
    {
      name: 'remeed-people',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ people: s.people }),
      merge: (saved, cur) => {
        const raw = (saved as Partial<State> | undefined)?.people;
        // Cards that this PR's first builds kept on the people: moved to their own setting.
        const moved = cardsOnPeople(raw);
        movedCards = Object.keys(moved).length > 0;
        usePeopleCards.getState().mergeIn(moved);
        return { ...cur, people: cleanPeople(raw) };
      },
      // …and written again here without them.
      onRehydrateStorage: () => (state) => {
        if (state && movedCards) queueMicrotask(() => usePeople.setState({ people: usePeople.getState().people }));
        movedCards = false;
      },
    },
  ),
);

/** The account's people, put together with this device's (a guest signing in to an account that has some). */
export function mergePeopleIn(other: People | null) {
  const mine = usePeople.getState().people;
  const people = mergePeople(mine, other);
  if (JSON.stringify(people) === JSON.stringify(mine)) return;
  usePeople.setState({ people });
  retagAll(people);
}

export const useLivePeople = () => livePeople(usePeople((s) => s.people));
