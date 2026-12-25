import { canWrite, parseThread } from './circle';
import { myShareIn, ownerRecords, writeRecord } from './circleApi';
import { capitalizeFirst, type List, type ListItem, nextOrder, readEntry } from './lists';
import { useLists } from './listsStore';
import { useWriting } from './writingPrefs';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** What a suggestion became: its entry, the list it went to, how to change it, how to take it back (the owner only). */
export type EntryPatch = Partial<Pick<ListItem, 'text' | 'qty' | 'unit' | 'note' | 'brand' | 'variant'>>;
export type Added = { listName: string; entry: ListItem; save: (patch: EntryPatch) => Promise<void>; undo?: () => void };

/**
 * Adds a chat suggestion. The owner adds to their own lists (and can undo); a member who may
 * edit the owner's lists adds to theirs. Throws 'no_access' when the member may not.
 */
export async function addSuggestion(me: string, owner: string, thread: string, name: string): Promise<Added> {
  const t = parseThread(thread);
  if (me === owner) {
    const st = useLists.getState();
    const own = t?.kind === 'list' ? st.lists.find((l) => l.id === t.id) : undefined;
    const listId = own?.id ?? st.groceriesId();
    const id = st.add(listId, name);
    if (!id) throw new Error('empty');
    const now = useLists.getState();
    const listName = now.lists.find((l) => l.id === listId)?.name ?? '';
    const entry = now.entries.find((e) => e.id === id)!;
    return {
      listName,
      entry,
      save: async (patch) => useLists.getState().edit(id, patch),
      undo: () => useLists.getState().removeEntry(id),
    };
  }
  const share = await myShareIn(owner, me);
  if (!canWrite(share, 'listItem')) throw new Error('no_access');
  const recs = await ownerRecords(owner, ['list', 'listItem']);
  const lists = recs.filter((r) => r.store === 'list').map((r) => r.data as unknown as List);
  const target =
    (t?.kind === 'list' ? lists.find((l) => l.id === t.id) : undefined) ??
    lists.filter((l) => l.kind === 'groceries').sort((a, b) => a.createdAt - b.createdAt)[0];
  if (!target) throw new Error('no_list');
  const siblings = recs.filter((r) => r.store === 'listItem').map((r) => r.data as unknown as ListItem).filter((e) => e.listId === target.id);
  const now = Date.now();
  const id = uid();
  const parsed = readEntry(target.kind, name);
  if (useWriting.getState().capitalize) parsed.text = capitalizeFirst(parsed.text);
  const entry: ListItem = { id, listId: target.id, ...parsed, done: false, addedBy: me, createdAt: now, updatedAt: now, order: nextOrder(siblings) };
  await writeRecord(owner, 'listItem', id, entry as unknown as Record<string, unknown>);
  let saved = entry;
  return {
    listName: target.name,
    entry,
    save: async (patch) => {
      saved = { ...saved, ...patch, updatedAt: Date.now() };
      await writeRecord(owner, 'listItem', id, saved as unknown as Record<string, unknown>);
    },
  };
}
