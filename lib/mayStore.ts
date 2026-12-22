// Whose data may be stored online (supabase/migrations/20261230000000_consent.sql), asked by the server
// functions before they read or write for someone. The database refuses anyway; asking first means
// skipping an account quietly instead of failing at each run. Copied into the functions by
// scripts/build-functions.sh.

type Answer = PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
type Db = { rpc: (fn: string, args: Record<string, unknown>) => Answer };

/** The database doesn't know the question yet (this function was deployed before the migration): as before it. */
const unknown = (e: { code?: string }) => e.code === 'PGRST202' || e.code === '42883';

/** Among these accounts, those whose data may be stored. */
export async function mayStoreAmong(db: Db, users: string[]): Promise<Set<string>> {
  const all = [...new Set(users)];
  if (!all.length) return new Set();
  const { data, error } = await db.rpc('storage_allowed_among', { p_users: all });
  if (error) {
    if (unknown(error)) return new Set(all);
    throw error;
  }
  return new Set(data as string[]);
}

export const mayStore = async (db: Db, user: string) => (await mayStoreAmong(db, [user])).has(user);
