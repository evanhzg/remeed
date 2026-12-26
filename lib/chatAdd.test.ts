import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addSuggestion } from './chatAdd';
import { threadKey } from './circle';

const api = vi.hoisted(() => ({ records: [] as object[], written: [] as Record<string, unknown>[] }));
vi.mock('./circleApi', () => ({
  myShareIn: async () => ({ role: 'editor', scopes: ['lists'] }),
  ownerRecords: async () => api.records,
  writeRecord: async (_owner: string, _store: string, _id: string, data: Record<string, unknown>) => void api.written.push(data),
}));
vi.mock('./writingPrefs', () => ({ useWriting: { getState: () => ({ capitalize: false }) } }));
vi.mock('./listsStore', () => ({ useLists: {} }));

const list = (id: string, kind: string) => ({ store: 'list', data: { id, name: id, kind, createdAt: 1 } });

describe('a chat suggestion added to someone’s list', () => {
  beforeEach(() => {
    api.records = [list('admin', 'todo'), list('courses', 'groceries')];
    api.written = [];
  });
  it('keeps a task as written', async () => {
    await addSuggestion('me', 'owner', threadKey('list', 'admin'), '3 rue Pasteur : rendre 20 €');
    expect(api.written[0]).toMatchObject({ listId: 'admin', text: '3 rue Pasteur : rendre 20 €' });
    expect(api.written[0]).not.toHaveProperty('qty');
    expect(api.written[0]).not.toHaveProperty('price');
  });
  it('still reads a quantity on groceries', async () => {
    await addSuggestion('me', 'owner', threadKey('list', 'courses'), '2 lait');
    expect(api.written[0]).toMatchObject({ listId: 'courses', text: 'lait', qty: 2 });
  });
});
