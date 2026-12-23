// My own words for the people of my circle, the invitations not accepted yet, and
// the messages others wrote lately. Online only; row-level security decides.

import { cleanScopes, type Role, type Scope } from './circle';
import type { Said } from './circlePeople';
import { cleanWords, noWords, type Words } from './circlePresets';
import { supabase } from './supabase';

/** My words, by person. null: the database doesn't keep them (yet), so they aren't offered. */
export async function myWords(me: string): Promise<Record<string, Words> | null> {
  const { data, error } = await supabase.from('circle_relations').select('other_id,relation,label,nickname').eq('user_id', me);
  if (error) {
    // No such table: the database without the migration.
    const code = (error as { code?: string }).code;
    if (code === 'PGRST205' || code === '42P01') return null;
    throw error;
  }
  return Object.fromEntries((data as ({ other_id: string } & Words)[]).map((r) => [r.other_id, cleanWords(r)]));
}

export async function saveWords(me: string, other: string, words: Words) {
  const clean = cleanWords(words);
  const { error } = noWords(clean)
    ? await supabase.from('circle_relations').delete().eq('user_id', me).eq('other_id', other)
    : await supabase.from('circle_relations').upsert({ user_id: me, other_id: other, ...clean }, { onConflict: 'user_id,other_id' });
  if (error) throw error;
}

export type Invitation = { code_hash: string; role: Role; scopes: Scope[]; expires_at: string; created_at: string } & Words;

/** My invitations still waiting, newest first. */
export async function pendingInvites(me: string): Promise<Invitation[]> {
  const ask = (columns: string) =>
    supabase.from('invites').select(columns).eq('owner_id', me).is('used_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false });
  let res = await ask('code_hash,role,scopes,expires_at,created_at,nickname,relation,label');
  // Without the migration there are no words on an invitation.
  if (res.error) res = await ask('code_hash,role,scopes,expires_at,created_at');
  if (res.error) throw res.error;
  return (res.data as unknown as Invitation[]).map((i) => ({ ...i, ...cleanWords(i), scopes: cleanScopes(i.scopes) }));
}

/**
 * My words for someone not here yet, on the invitation just made (known by when it
 * ends): the database gives them to me once it is accepted. Without the migration
 * they stay on this device only.
 */
export async function nameInvite(me: string, expiresAt: string, words: Words) {
  await supabase.from('invites').update(cleanWords(words)).eq('owner_id', me).eq('expires_at', expiresAt).is('used_at', null);
}

/** The link stops working. */
export async function cancelInvite(me: string, by: { code_hash: string } | { expires_at: string }) {
  const q = supabase.from('invites').delete().eq('owner_id', me).is('used_at', null);
  const { error } = 'code_hash' in by ? await q.eq('code_hash', by.code_hash) : await q.eq('expires_at', by.expires_at);
  if (error) throw error;
}

/** What others wrote lately in discussions I can read: who, where and when, never the words. */
export async function recentlySaid(me: string, since: string): Promise<Said[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('owner_id,thread,author_id,created_at')
    .neq('author_id', me)
    .gt('created_at', since)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data as Said[];
}
