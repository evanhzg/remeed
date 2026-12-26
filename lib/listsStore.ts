import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { getActor } from './actor';
import { assigneeOf, isStale, periodIndex, rebase } from './chores';
import { createJSONStorage, persist } from 'zustand/middleware';
import { fromTemplate, TEMPLATES } from './exercises';
import { type Chapter, cleanChapter, removeChapter, renameChapter, saveChapter } from './goals';
import { isFr, tpk } from './i18n';
import { typeOf } from './itemTypes';
import { copyName, placesOf, type Section } from './outline';
import { boxWord } from './packs';
import { useStore } from './store';
import {
  addCat, addSub, applyTyped, type Cat, freeName, makeEntry, moveCat, type Repeat,
  type List, type ListItem, type ListKind, listKindFor, moveOrder, needsPharmacy, PHARMACY_SEED_ID, nextOrder, pendingFor, PUT_BACK, redundantSeeds, remember, SEED_PREFIX, sortLists, type Swap, takenPatch, ticked, keepPrices } from './lists';
import { useWriting } from './writingPrefs';
import { blockList, type Exercise, exercisesOf, newWeights, type Session } from './workout';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

type State = {
  lists: List[];
  entries: ListItem[];
  /** Past entry texts per list, for suggestions. This device only. */
  history: Record<string, string[]>;
  /** Per list, the last price of what was cleared from it, by normalized name: next week's shopping has it again. This device only. */
  prices: Record<string, Record<string, number>>;
  /** Per list, what the last "Clear ticked" took away (texts): offered again, ticked, in "See all". This device only. */
  cleared?: Record<string, string[]>;
  seeded: boolean;
  /** The pharmacy list was offered once (never again, even if deleted). Missing on older saves. */
  pharmacySeeded?: boolean;
  seed: () => void;
  /** Creates the Pharmacie list once, when there is a medication, insulin, sensor, site or supply item. */
  ensurePharmacy: () => void;
  /** The first list of this kind, created if there is none. */
  listIdOf: (kind: 'groceries' | 'pharmacy') => string;
  dropRedundantSeeds: () => void;
  addList: (name: string, kind: ListKind) => string;
  renameList: (id: string, name: string) => void;
  /** Its own drawn icon; none = its kind's. */
  setListIcon: (id: string, icon: string | undefined) => void;
  /** Whom the list is for (lib/people.ts); undefined: the main person. */
  setListFor: (id: string, tag: List['for']) => void;
  removeList: (id: string) => void;
  /** The first groceries list, created if there is none. */
  groceriesId: () => string;
  /** Adds what was typed ("2 lait"); returns the new entry's id. */
  add: (listId: string, input: string, extra?: Partial<Pick<ListItem, 'itemId' | 'qty' | 'cat'>>) => string | undefined;
  /**
   * What the person typed on a list: "a, b" is two rows on a shopping list, and something already
   * on it is added to its row. Returns how many rows were written and how to take them back.
   */
  addTyped: (listId: string, input: string, extra?: Partial<Pick<ListItem, 'cat'>>) => { added: number; merged: ListItem[]; undo: () => void };
  edit: (id: string, patch: Partial<Pick<ListItem, 'text' | 'qty' | 'unit' | 'note' | 'ex' | 'chapter' | 'cat' | 'sub' | 'icon' | 'brand' | 'variant' | 'price'>>) => void;
  /** Categories and sub-categories: a new name follows on its entries; a removed one leaves them unsorted. */
  addCat: (listId: string, name: string) => void;
  renameCat: (listId: string, from: string, to: string) => void;
  removeCat: (listId: string, name: string) => void;
  moveCat: (listId: string, name: string, dir: -1 | 1) => void;
  addSub: (listId: string, cat: string, name: string) => void;
  renameSub: (listId: string, cat: string, from: string, to: string) => void;
  removeSub: (listId: string, cat: string, name: string) => void;
  /** Ticks an entry, optionally noting what was taken instead. */
  tick: (id: string, swap?: Swap) => void;
  /** A taken entry (ticked or at home) goes back to buy. */
  putBack: (id: string) => void;
  /** Every ticked entry of a list back to get (at home stays at home); returns how many and how to take it back. */
  putAllBack: (listId: string) => { count: number; undo: () => void };
  /** Several past entries again, each its own row; returns how many and how to take them back. */
  addMany: (listId: string, texts: string[], cat?: string) => { added: number; undo: () => void };
  clearSwap: (id: string) => void;
  /** Marks an entry as already owned at home, or back to buy. */
  toggleHome: (id: string) => void;
  restocked: (id: string) => void;
  move: (id: string, dir: -1 | 1, siblings: ListItem[]) => void;
  removeEntry: (id: string) => void;
  /** The same entry again, still to do: right after it ('here'), or at the end of each of these blocks. */
  duplicateEntry: (id: string, to?: 'here' | string[]) => void;
  /** Who does it: an account id, "~" and a typed first name, or nobody. */
  assign: (id: string, person: string | undefined) => void;
  /** Starts over every day or week, or never; turns keep counting from today. */
  setRepeat: (listId: string, repeat: Repeat | undefined) => void;
  /** Chores take turns between these people, in this order, from this period on; none: no turns. */
  setRota: (listId: string, people: string[] | undefined) => void;
  /** The entries put in this order, in these blocks. */
  arrange: (listId: string, sections: Section[]) => void;
  /** A workout routine, empty or from a template (lib/exercises.ts). */
  addRoutine: (name: string, template?: string) => string;
  /** The routine again, without its past sessions. Returns the new id. */
  duplicateRoutine: (id: string) => string | undefined;
  addExercise: (listId: string, text: string, ex: Exercise, chapter?: string) => void;
  setDays: (listId: string, days: number[]) => void;
  /** Creates or edits a block: a new name renames it on its exercises too. Returns the stored name ('' if refused). */
  saveBlock: (listId: string, original: string | null, f: { name: string; rounds?: number }) => string;
  /** With its exercises. */
  deleteBlock: (listId: string, name: string) => void;
  duplicateBlock: (listId: string, name: string) => void;
  /** Keeps a finished session, and its last weights for next time. Returns its id. */
  saveSession: (listId: string, session: Session) => string;
  clearDone: (listId: string) => void;
  /** Puts a stock item on the list its type belongs to (pharmacy or groceries), once; returns that list's id. */
  addStockItem: (itemId: string, name: string, listId?: string) => string | undefined;
};

export const useLists = create<State>()(
  persist(
    (set, get) => {
      const patch = (id: string, p: Partial<ListItem>) =>
        set({ entries: get().entries.map((e) => (e.id === id ? { ...e, ...p, updatedAt: Date.now() } : e)) });
      const patchList = (id: string, p: (l: List) => Partial<List>) =>
        set({ lists: get().lists.map((l) => (l.id === id ? { ...l, ...p(l), updatedAt: Date.now() } : l)) });
      const catsOf = (listId: string): Cat[] => get().lists.find((l) => l.id === listId)?.cats ?? [];
      /** Changes the entries of one list matching `when`. */
      const patchWhere = (listId: string, when: (e: ListItem) => boolean, p: Partial<ListItem>) => {
        const now = Date.now();
        set({ entries: get().entries.map((e) => (e.listId === listId && when(e) ? { ...e, ...p, updatedAt: now } : e)) });
      };
      const newList = (id: string, name: string, kind: ListKind): List => {
        const now = Date.now();
        return { id, name, kind, createdAt: now, updatedAt: now, order: nextOrder(get().lists) };
      };
      return {
        lists: [],
        entries: [],
        history: {},
        prices: {},
        seeded: false,
        seed: () => {
          if (get().seeded) return;
          const list = newList(SEED_PREFIX + uid(), isFr ? 'Courses' : 'Groceries', 'groceries');
          set({ lists: [...get().lists, list], seeded: true });
        },
        ensurePharmacy: () => {
          const { lists, pharmacySeeded } = get();
          if (lists.some((l) => l.kind === 'pharmacy')) return void (pharmacySeeded || set({ pharmacySeeded: true }));
          if (pharmacySeeded || !needsPharmacy(useStore.getState().items.map(typeOf))) return;
          const list: List = { ...newList(PHARMACY_SEED_ID, isFr ? 'Pharmacie' : 'Pharmacy', 'pharmacy'), icon: 'medkit-outline' };
          set({ lists: [...lists, list], pharmacySeeded: true });
        },
        listIdOf: (kind) => {
          const found = sortLists(get().lists).find((l) => l.kind === kind);
          if (found) return found.id;
          return kind === 'groceries' ? get().groceriesId() : get().addList(isFr ? 'Pharmacie' : 'Pharmacy', 'pharmacy');
        },
        dropRedundantSeeds: () => {
          const drop = redundantSeeds(get().lists, get().entries);
          if (drop.length) set({ lists: get().lists.filter((l) => !drop.includes(l.id)) });
        },
        addList: (name, kind) => {
          const id = uid();
          set({ lists: [...get().lists, newList(id, name.trim(), kind)] });
          return id;
        },
        renameList: (id, name) => {
          if (!name.trim()) return;
          set({ lists: get().lists.map((l) => (l.id === id ? { ...l, name: name.trim(), updatedAt: Date.now() } : l)) });
        },
        setListIcon: (id, icon) => set({ lists: get().lists.map((l) => (l.id === id ? { ...l, icon, updatedAt: Date.now() } : l)) }),
        setListFor: (id, tag) => set({ lists: get().lists.map((l) => (l.id === id ? { ...l, for: tag, updatedAt: Date.now() } : l)) }),
        removeList: (id) => {
          const { [id]: _gone, ...cleared } = get().cleared ?? {};
          set({ lists: get().lists.filter((l) => l.id !== id), entries: get().entries.filter((e) => e.listId !== id), cleared });
        },
        groceriesId: () => {
          const found = sortLists(get().lists).find((l) => l.kind === 'groceries');
          return found?.id ?? get().addList(isFr ? 'Courses' : 'Groceries', 'groceries');
        },
        add: (listId, input, extra) => {
          const now = Date.now();
          const { entries, history, lists, prices } = get();
          const kind = lists.find((l) => l.id === listId)?.kind;
          const entry = makeEntry({ id: uid(), listId, kind, input, now, entries, cats: catsOf(listId), capitalize: useWriting.getState().capitalize, prices: prices[listId], extra });
          if (!entry) return undefined;
          set({
            entries: [...entries, entry],
            history: { ...history, [listId]: remember(history[listId] ?? [], entry.text) },
            // A list that has been used is no longer a disposable first list.
            lists: lists.map((l) => (l.id === listId && l.updatedAt === l.createdAt ? { ...l, updatedAt: Math.max(now, l.createdAt + 1) } : l)),
          });
          return entry.id;
        },
        addTyped: (listId, input, extra) => {
          const kind = get().lists.find((l) => l.id === listId)?.kind;
          const now = Date.now();
          const capitalize = useWriting.getState().capitalize;
          const prices = get().prices[listId];
          const r = applyTyped(get().entries, listId, kind, input, extra?.cat, (part, entries) => makeEntry({ id: uid(), listId, kind, input: part, now, entries, cats: catsOf(listId), capitalize, prices, extra }));
          const changed = new Map(r.merged.map((m) => [m.after.id, { ...m.after, updatedAt: now }]));
          const { history, lists } = get();
          set({
            entries: [...get().entries.map((e) => changed.get(e.id) ?? e), ...r.added],
            history: r.added.length ? { ...history, [listId]: r.added.reduce((h, e) => remember(h, e.text), history[listId] ?? []) } : history,
            lists: r.added.length ? lists.map((l) => (l.id === listId && l.updatedAt === l.createdAt ? { ...l, updatedAt: Math.max(now, l.createdAt + 1) } : l)) : lists,
          });
          const added = r.added.map((e) => e.id);
          const undo = () =>
            set({
              entries: get()
                .entries.filter((e) => !added.includes(e.id))
                .map((e) => {
                  const was = r.merged.find((m) => m.before.id === e.id)?.before;
                  return was ? { ...was, updatedAt: Date.now() } : e;
                }),
            });
          return { added: added.length, merged: r.merged.map((m) => m.after), undo };
        },
        edit: (id, p) => patch(id, p),
        addCat: (listId, name) => patchList(listId, (l) => ({ cats: addCat(l.cats, name) })),
        renameCat: (listId, from, to) => {
          const cats = catsOf(listId);
          const name = freeName(cats.map((c) => c.name), from, to);
          if (!name) return;
          patchList(listId, () => ({ cats: cats.map((c) => (c.name === from ? { ...c, name } : c)) }));
          patchWhere(listId, (e) => e.cat === from, { cat: name });
        },
        removeCat: (listId, name) => {
          patchList(listId, (l) => ({ cats: (l.cats ?? []).filter((c) => c.name !== name) }));
          patchWhere(listId, (e) => e.cat === name, { cat: undefined, sub: undefined });
        },
        moveCat: (listId, name, dir) => patchList(listId, (l) => ({ cats: moveCat(l.cats, name, dir) })),
        addSub: (listId, cat, name) => patchList(listId, (l) => ({ cats: addSub(l.cats, cat, name) })),
        renameSub: (listId, cat, from, to) => {
          const subs = catsOf(listId).find((c) => c.name === cat)?.subs ?? [];
          const name = freeName(subs, from, to);
          if (!name) return;
          patchList(listId, (l) => ({ cats: (l.cats ?? []).map((c) => (c.name === cat ? { ...c, subs: subs.map((x) => (x === from ? name : x)) } : c)) }));
          patchWhere(listId, (e) => e.cat === cat && e.sub === from, { sub: name });
        },
        removeSub: (listId, cat, name) => {
          patchList(listId, (l) => ({ cats: (l.cats ?? []).map((c) => (c.name === cat ? { ...c, subs: (c.subs ?? []).filter((x) => x !== name) } : c)) }));
          patchWhere(listId, (e) => e.cat === cat && e.sub === name, { sub: undefined });
        },
        tick: (id, swap) => patch(id, takenPatch(Date.now(), swap, getActor())),
        putBack: (id) => patch(id, PUT_BACK),
        putAllBack: (listId) => {
          // On a list that starts over, what is already to do again is left alone.
          const l = get().lists.find((x) => x.id === listId);
          const was = ticked(get().entries, listId).filter((e) => !l || !isStale(l, e, Date.now()));
          const ids = new Set(was.map((e) => e.id));
          const now = Date.now();
          // Bought again, it goes back into the stock again: its restock is forgotten.
          set({ entries: get().entries.map((e) => (ids.has(e.id) ? { ...e, ...PUT_BACK, home: e.home, restockedAt: undefined, updatedAt: now } : e)) });
          // Only those still as "Put all back" left them go back to ticked.
          const undo = () => {
            const at = Date.now();
            set({
              entries: get().entries.map((e) => {
                const w = ids.has(e.id) && !e.done ? was.find((x) => x.id === e.id) : undefined;
                return w ? { ...e, done: true, doneAt: w.doneAt, doneBy: w.doneBy, swap: w.swap, restockedAt: w.restockedAt, updatedAt: at } : e;
              }),
            });
          };
          return { count: was.length, undo };
        },
        addMany: (listId, texts, cat) => {
          const added = texts.map((text) => get().add(listId, text, cat ? { cat } : undefined)).filter((x): x is string => !!x);
          return { added: added.length, undo: () => set({ entries: get().entries.filter((e) => !added.includes(e.id)) }) };
        },
        clearSwap: (id) => patch(id, { swap: undefined }),
        toggleHome: (id) => {
          const e = get().entries.find((x) => x.id === id);
          if (e) patch(id, { home: !e.home });
        },
        restocked: (id) => patch(id, { restockedAt: Date.now() }),
        move: (id, dir, siblings) => {
          const order = moveOrder(siblings, id, dir);
          if (order !== undefined) patch(id, { order });
        },
        removeEntry: (id) => set({ entries: get().entries.filter((e) => e.id !== id) }),
        assign: (id, person) => patch(id, assigneeOf(person)),
        setRepeat: (listId, repeat) => {
          const l = get().lists.find((x) => x.id === listId);
          if (!l) return;
          const now = Date.now();
          // Who does each chore today stays so; turns, which need a repeat, count again from today.
          if (JSON.stringify(l.repeat ?? null) === JSON.stringify(repeat ?? null)) return;
          const { changed } = rebase(l, get().entries, undefined, now, getActor());
          const byId = new Map(changed.map((e) => [e.id, { ...e, updatedAt: now }]));
          if (byId.size) set({ entries: get().entries.map((e) => byId.get(e.id) ?? e) });
          const rota = l.rota && repeat ? { people: l.rota.people, from: periodIndex(repeat, now) } : undefined;
          patchList(listId, () => ({ repeat, rota }));
        },
        setRota: (listId, people) => {
          const l = get().lists.find((x) => x.id === listId);
          if (!l) return;
          const now = Date.now();
          const { rota, changed } = rebase(l, get().entries, people, now, getActor());
          const byId = new Map(changed.map((e) => [e.id, { ...e, updatedAt: now }]));
          if (byId.size) set({ entries: get().entries.map((e) => byId.get(e.id) ?? e) });
          patchList(listId, () => ({ rota }));
        },
        duplicateEntry: (id, to = 'here') => {
          const e = get().entries.find((x) => x.id === id);
          if (!e) return;
          const now = Date.now();
          const at = (x: ListItem) => x.order ?? x.createdAt;
          const mine = exercisesOf(get().entries, e.listId);
          const next = mine[mine.findIndex((x) => x.id === id) + 1];
          const { done: _d, doneAt: _a, doneBy: _b, home: _h, swap: _s, restockedAt: _r, ...kept } = e;
          const copy = (order: number, chapter = kept.chapter): ListItem => ({ ...kept, id: uid(), chapter, done: false, createdAt: now, updatedAt: now, order });
          const last = Math.max(...mine.map(at));
          const copies = to === 'here' ? [copy(next ? (at(e) + at(next)) / 2 : at(e) + 1)] : to.map((chapter, i) => copy(last + 1 + i, chapter));
          set({ entries: [...get().entries, ...copies] });
        },
        arrange: (listId, sections) => {
          const now = Date.now();
          const places = placesOf(sections);
          const entries = get().entries.map((e) => {
            const p = places.get(e.id);
            return !p || (e.order === p.order && e.chapter === p.chapter) ? e : { ...e, order: p.order, chapter: p.chapter, updatedAt: now };
          });
          const names = sections.map((x) => x.key).filter(Boolean);
          set({ entries });
          if (names.length) patchList(listId, (l) => ({ chapters: names.map((name, order) => ({ ...l.chapters?.find((c) => c.name === name), name, order })) }));
        },
        addRoutine: (name, template) => {
          const id = uid();
          const now = Date.now();
          const t = TEMPLATES.find((x) => x.id === template);
          const { chapters, items } = t ? fromTemplate(t, isFr) : { chapters: undefined, items: [] };
          const entries = items.map((i, k): ListItem => ({ ...i, id: uid(), listId: id, done: false, createdAt: now, updatedAt: now, order: k + 1 }));
          set({ lists: [...get().lists, { ...newList(id, name.trim(), 'workout'), ...(chapters ? { chapters } : {}) }], entries: [...get().entries, ...entries] });
          return id;
        },
        duplicateRoutine: (from) => {
          const { lists, entries } = get();
          const list = lists.find((l) => l.id === from);
          if (!list) return undefined;
          const id = uid();
          const now = Date.now();
          const copies = exercisesOf(entries, from).map((e, k): ListItem => ({ ...e, id: uid(), listId: id, createdAt: now, updatedAt: now, order: k + 1 }));
          const copy: List = { ...newList(id, copyName(list.name, lists.map((l) => l.name), 80), 'workout'), chapters: list.chapters };
          set({ lists: [...lists, copy], entries: [...entries, ...copies] });
          return id;
        },
        addExercise: (listId, text, ex, chapter) => {
          if (!text.trim()) return;
          const now = Date.now();
          const order = nextOrder(get().entries.filter((e) => e.listId === listId));
          const entry: ListItem = { id: uid(), listId, text: text.trim(), done: false, createdAt: now, updatedAt: now, order, ex, ...(chapter ? { chapter } : {}) };
          set({ entries: [...get().entries, entry] });
        },
        setDays: (listId, days) => patchList(listId, () => ({ days: days.length ? [...days].sort() : undefined })),
        saveBlock: (listId, original, f) => {
          const list = get().lists.find((l) => l.id === listId);
          const name = cleanChapter(f.name);
          if (!list || !name) return '';
          const now = Date.now();
          const items = exercisesOf(get().entries, listId);
          // Every block gets its place, so a new one goes last and the others stay put.
          let chapters: Chapter[] | undefined = blockList(list.chapters, items).map((c, order) => ({ ...c, order }));
          let moved: string[] = [];
          if (original && original !== name) {
            const r = renameChapter(chapters, items as unknown as Parameters<typeof renameChapter>[1], original, name);
            chapters = r.chapters;
            moved = r.stepIds;
          }
          const order = chapters?.find((c) => c.name === name)?.order ?? chapters?.length ?? 0;
          chapters = saveChapter(chapters, name, { order, rounds: f.rounds });
          patchList(listId, () => ({ chapters }));
          if (moved.length) set({ entries: get().entries.map((e) => (moved.includes(e.id) ? { ...e, chapter: name, updatedAt: now } : e)) });
          return name;
        },
        deleteBlock: (listId, name) => {
          patchList(listId, (l) => ({ chapters: removeChapter(l.chapters, name) }));
          set({ entries: get().entries.filter((e) => !(e.listId === listId && !e.session && e.chapter === name)) });
        },
        duplicateBlock: (listId, name) => {
          const list = get().lists.find((l) => l.id === listId);
          if (!list) return;
          const items = exercisesOf(get().entries, listId);
          const blocks = blockList(list.chapters, items);
          const i = blocks.findIndex((b) => b.name === name);
          if (i < 0) return;
          const now = Date.now();
          const to = copyName(name, blocks.map((b) => b.name));
          const first = nextOrder(get().entries.filter((e) => e.listId === listId));
          const copies = items.filter((e) => e.chapter === name).map((e, k): ListItem => ({ ...e, id: uid(), chapter: to, createdAt: now, updatedAt: now, order: first + k }));
          patchList(listId, () => ({ chapters: [...blocks.slice(0, i + 1), { ...blocks[i], name: to }, ...blocks.slice(i + 1)].map((c, order) => ({ ...c, order })) }));
          set({ entries: [...get().entries, ...copies] });
        },
        saveSession: (listId, session) => {
          const id = uid();
          const now = Date.now();
          const weights = new Map(newWeights(session, exercisesOf(get().entries, listId)).map((w) => [w.id, w.ex]));
          const entry: ListItem = { id, listId, text: '', done: true, doneAt: now, createdAt: now, updatedAt: now, session };
          set({ entries: [...get().entries.map((e) => (weights.has(e.id) ? { ...e, ex: weights.get(e.id), updatedAt: now } : e)), entry] });
          return id;
        },
        clearDone: (listId) => {
          const { entries, prices, cleared } = get();
          const l = get().lists.find((x) => x.id === listId);
          // On a list that starts over, what is already to do again stays.
          const gone = entries.filter((e) => e.listId === listId && e.done && !e.session && !(l && isStale(l, e, Date.now())));
          if (!gone.length) return;
          set({
            entries: entries.filter((e) => !gone.includes(e)),
            prices: { ...prices, [listId]: keepPrices(prices[listId], gone) },
            cleared: { ...cleared, [listId]: [...new Set(gone.map((e) => e.text))] },
          });
        },
        addStockItem: (itemId, name, chosen) => {
          const item = useStore.getState().items.find((i) => i.id === itemId);
          const kind = listKindFor(item ? typeOf(item) : 'other', item?.name ?? name);
          const there = pendingFor(get().entries, get().lists.filter((l) => l.kind === 'groceries' || l.kind === 'pharmacy' || l.id === chosen).map((l) => l.id), itemId);
          if (there) return there.listId;
          const listId = chosen && get().lists.some((l) => l.id === chosen) ? chosen : get().listIdOf(kind);
          // The name is taken as it is: "Capteur 2 jours" is not a quantity. An item bought by the box asks for one box.
          const id = get().add(listId, name, { itemId });
          if (id) patch(id, item?.box ? { text: name, qty: 1, unit: boxWord(item.box.label, 1, tpk.words) } : { text: name, qty: undefined, unit: undefined });
          return listId;
        },
      };
    },
    {
      name: 'remeed-lists',
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => (state) => {
        state?.seed();
        // Items may load a moment after the lists: look again once they are there.
        if (useStore.persist.hasHydrated()) state?.ensurePharmacy();
        else useStore.persist.onFinishHydration(() => useLists.getState().ensurePharmacy());
      },
    },
  ),
);

/** False until the saved lists are loaded. */
export function useListsReady() {
  const [ready, setReady] = useState(() => useLists.persist?.hasHydrated() ?? false);
  useEffect(() => {
    if (useLists.persist.hasHydrated()) setReady(true);
    return useLists.persist.onFinishHydration(() => setReady(true));
  }, []);
  return ready;
}
