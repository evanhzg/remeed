import { describe, expect, it, vi } from 'vitest';
import { mayStore, mayStoreAmong } from './mayStore';

const db = (data: unknown, error: { code?: string } | null = null) => ({ rpc: vi.fn(async () => ({ data, error })) });

describe('whose data may be stored', () => {
  it('asks once for everyone, each account once', async () => {
    const d = db(['a']);
    expect([...(await mayStoreAmong(d, ['a', 'b', 'a']))]).toEqual(['a']);
    expect(d.rpc).toHaveBeenCalledExactlyOnceWith('storage_allowed_among', { p_users: ['a', 'b'] });
  });
  it('asks nothing for nobody', async () => {
    const d = db([]);
    expect((await mayStoreAmong(d, [])).size).toBe(0);
    expect(d.rpc).not.toHaveBeenCalled();
  });
  it('one account', async () => {
    expect(await mayStore(db(['a']), 'a')).toBe(true);
    expect(await mayStore(db([]), 'a')).toBe(false);
  });
  it('before the migration, goes on as before; any other failure is a failure', async () => {
    expect(await mayStore(db(null, { code: 'PGRST202' }), 'a')).toBe(true);
    await expect(mayStore(db(null, { code: '57014' }), 'a')).rejects.toEqual({ code: '57014' });
  });
});
