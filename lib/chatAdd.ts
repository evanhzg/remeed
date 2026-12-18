import { canWrite, parseThread } from './circle';
import { myShareIn, ownerRecords, writeRecord } from './circleApi';
import { type List, type ListItem, nextOrder, parseEntry } from './lists';
import { useLists } from './listsStore';

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** Where a suggestion goes: the thread's own list, else the shopping list. */
export type Added = { listName: string; undo?: () => void };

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
    const listName = useLists.getState().lists.find((l) => l.id === listId)?.name ?? '';
    return { listName, undo: () => useLists.getState().removeEntry(id) };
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
  const entry: ListItem = { id, listId: target.id, ...parseEntry(name), done: false, addedBy: me, createdAt: now, updatedAt: now, order: nextOrder(siblings) };
  await writeRecord(owner, 'listItem', id, entry as unknown as Record<string, unknown>);
  return { listName: target.name };
}
