import { useEffect, useState } from 'react';
import { MOVES_READ } from './predict';
import { cleanScopes, type Message, type Role, type Scope, type Share } from './circle';
import { ConsentNeeded, requireConsent } from './consentStore';
import { useMyColor } from './myColor';
import { giveUpAfter } from './giveUp';
import { supabase } from './supabase';
import { type Answer, type Outgoing, SENT } from './outbox';
import type { Photo } from './photo';
import type { SeenRow } from './seenText';
import { watchSession } from './session';

// The sharing circle, online: everything here talks to Supabase directly
// (row-level security decides what comes back). Nothing in it runs signed out.

export type Me = { id: string; email?: string };

/** The signed-in account; undefined while loading, null when signed out. Reads the stored session only. */
export function useMe(): Me | null | undefined {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  useEffect(() => {
    // Out of reach, it stays as it was: not signed out.
    const subscription = watchSession((session) => setMe(session ? { id: session.user.id, email: session.user.email } : null));
    return () => subscription.unsubscribe();
  }, []);
  return me;
}

const check = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

/* ---------- Profiles ---------- */

export async function names(ids: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return {};
  const rows = check(await supabase.from('profiles').select('user_id,name').in('user_id', unique)) as { user_id: string; name: string }[];
  return Object.fromEntries(rows.map((r) => [r.user_id, r.name]));
}

export type Profile = { name: string; color: string | null };

/** Names and colour preferences of people in my circle (and mine). Without the colour column (migration not applied yet) it is names only. */
export async function profiles(ids: string[]): Promise<Record<string, Profile>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return {};
  const full = await supabase.from('profiles').select('user_id,name,color').in('user_id', unique);
  if (!full.error) return Object.fromEntries((full.data as { user_id: string; name: string; color: string | null }[]).map((r) => [r.user_id, { name: r.name, color: r.color }]));
  return Object.fromEntries(Object.entries(await names(unique)).map(([id, name]) => [id, { name, color: null }]));
}

/** Writes my colour on my profile; false when there is no profile yet (it needs a name first). */
export async function saveColor(me: string, color: string | null): Promise<boolean> {
  const rows = check(await supabase.from('profiles').update({ color }).eq('user_id', me).select('user_id')) as unknown[];
  return rows.length > 0;
}

export async function myName(me: string): Promise<string> {
  return (await names([me]))[me] ?? '';
}

export async function saveName(me: string, name: string) {
  const existing = check(await supabase.from('profiles').select('user_id').eq('user_id', me));
  if ((existing as unknown[]).length) check(await supabase.from('profiles').update({ name: name.trim() }).eq('user_id', me));
  else check(await supabase.from('profiles').insert({ user_id: me, name: name.trim(), ...(useMyColor.getState().color ? { color: useMyColor.getState().color } : {}) }));
}

/* ---------- Invites (circle function) ---------- */

export class CircleError extends Error {}

async function circle<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('circle', { body });
  if (error) {
    let code = 'server';
    try {
      const res = (error as { context?: Response }).context;
      code = ((await res?.json()) as { error?: string })?.error ?? code;
    } catch {
      // Not a JSON answer (offline, gateway): keep 'server'.
    }
    throw new CircleError(code);
  }
  return data as T;
}

export type InviteInfo = { owner_name: string | null; role: Role; scopes: Scope[]; expires_at: string };
export type Joined = { owner_id: string; owner_name: string | null; role: Role; scopes: Scope[] };

/** Sharing one's space: there must be something of it online. Joining someone else's needs nothing. */
export async function createInvite(role: Role, scopes: Scope[]) {
  await requireConsent();
  return circle<{ code: string; expires_at: string }>({ action: 'invite.create', role, scopes });
}
export const peekInvite = (code: string) => circle<InviteInfo>({ action: 'invite.peek', code });
export const acceptInvite = (code: string) => circle<Joined>({ action: 'invite.accept', code });

/** Creates the account from the invitation, then signs in with it. */
export async function signUpWithInvite(code: string, form: { name: string; email: string; password: string }): Promise<Joined> {
  const joined = await circle<Joined>({ action: 'invite.signup', code, ...form });
  const { error } = await supabase.auth.signInWithPassword({ email: form.email.trim(), password: form.password });
  if (error) throw error;
  return joined;
}

/* ---------- Shares ---------- */

export type Person = Share & { name: string };

const asShare = (s: Share): Share => ({ ...s, scopes: cleanScopes(s.scopes), notify: cleanScopes(s.notify) });

/** People I share with (I am the owner). */
export async function myCircle(me: string): Promise<Person[]> {
  const rows = (check(await supabase.from('shares').select('owner_id,member_id,role,scopes,notify,created_at').eq('owner_id', me).order('created_at')) as Share[]).map(asShare);
  const who = await names(rows.map((r) => r.member_id));
  return rows.map((r) => ({ ...r, name: who[r.member_id] ?? '' }));
}

/** Owners who share with me. `name` is the owner's. */
export async function circlesIBelong(me: string): Promise<Person[]> {
  const rows = (check(await supabase.from('shares').select('owner_id,member_id,role,scopes,notify,created_at').eq('member_id', me).order('created_at')) as Share[]).map(asShare);
  const who = await names(rows.map((r) => r.owner_id));
  return rows.map((r) => ({ ...r, name: who[r.owner_id] ?? '' }));
}

export async function myShareIn(owner: string, me: string): Promise<Share | null> {
  const rows = check(await supabase.from('shares').select('owner_id,member_id,role,scopes,notify').eq('owner_id', owner).eq('member_id', me)) as Share[];
  return rows[0] ? asShare(rows[0]) : null;
}

/** Owner: role and scopes. Member: notify. The database refuses anything else. */
export async function updateShare(owner: string, member: string, patch: { role?: Role; scopes?: Scope[] } | { notify: Scope[] }) {
  check(await supabase.from('shares').update(patch).eq('owner_id', owner).eq('member_id', member));
}

/** The owner removes someone, or a member leaves. */
export async function removeShare(owner: string, member: string) {
  check(await supabase.from('shares').delete().eq('owner_id', owner).eq('member_id', member));
}

/* ---------- Who saw what ---------- */

/** When the people of my circle last opened my space; null when it can't be told (offline, or the database without it yet). */
export async function shareViews(me: string): Promise<SeenRow[] | null> {
  const { data, error } = await supabase.from('share_views').select('member_id,scope,seen_at').eq('owner_id', me);
  return error ? null : (data as SeenRow[]);
}

/** Whether openings of `owner`'s space are kept, so that I am only told so when they are. */
export async function seenIsNoted(owner: string, me: string): Promise<boolean> {
  const { error } = await supabase.from('share_views').select('scope').eq('owner_id', owner).eq('member_id', me).limit(1);
  return !error;
}

/** I just opened these parts of `owner`'s space. A failure is silent: there is nothing to do about it. */
export async function markSeen(owner: string, scopes: Scope[]): Promise<void> {
  await supabase.rpc('mark_seen', { p_owner: owner, p_scopes: scopes }).then(undefined, () => undefined);
}

/* ---------- The owner's space ---------- */

export type Rec = { store: string; id: string; data: Record<string, unknown> };

export async function ownerRecords(owner: string, stores: string[], entriesSince?: string): Promise<Rec[]> {
  if (!stores.length) return [];
  const base = () => supabase.from('records').select('store,id,data').eq('user_id', owner).eq('deleted', false);
  const rest = stores.filter((s) => s !== 'entry' && s !== 'cgm' && s !== 'move');
  const queries = [rest.length ? base().in('store', rest) : null];
  if (stores.includes('entry')) queries.push(base().eq('store', 'entry').gte('data->>at', entriesSince ?? new Date(Date.now() - 2 * 86_400_000).toISOString()));
  // Newest first: what is left is estimated from the history (a move's `at` is 13 digits, text order works).
  if (stores.includes('move')) queries.push(base().eq('store', 'move').order('data->>at', { ascending: false }).limit(MOVES_READ));
  if (stores.includes('cgm')) queries.push(base().eq('store', 'cgm').gte('data->>at', new Date(Date.now() - 45 * 60_000).toISOString()));
  const results = await Promise.all(queries.map((q) => q ?? Promise.resolve({ data: [], error: null })));
  return results.flatMap((r) => check(r) as Rec[]);
}

/** An editor adds or changes a record in the owner's space (the server stamps the time). */
export async function writeRecord(owner: string, store: string, id: string, data: Record<string, unknown>) {
  check(
    await supabase
      .from('records')
      .upsert({ user_id: owner, store, id, data, deleted: false, updated_at: new Date().toISOString() }, { onConflict: 'user_id,store,id' }),
  );
}

/** The account signed in on this device, if any. */
export const sessionUser = async (): Promise<string | undefined> => (await supabase.auth.getSession()).data.session?.user.id;

/** Calls `cb` at sign-in and when the session is renewed (outside supabase-js's own lock). */
export function onSignedIn(cb: () => void) {
  supabase.auth.onAuthStateChange((e) => void ((e === 'SIGNED_IN' || e === 'INITIAL_SESSION' || e === 'TOKEN_REFRESHED') && setTimeout(cb, 0)));
}

/** The answer when the row to change is no longer there: its owner removed it. */
export const GONE = 'gone';

/**
 * Writes one record of `owner`'s as `me`, and says how it went instead of throwing: the answer of a
 * change waiting on the phone (lib/sharedQueue.ts). Written by its id, so sending it again lands on
 * the same row. A new row is inserted; a row that was there is only updated while it is still
 * there, so a change never brings back what its owner removed (answer GONE). Another account
 * signed in meanwhile: not sent, tried again later.
 */
export async function putRecord(me: string, owner: string, store: string, id: string, data: Record<string, unknown>, mode: 'new' | 'update'): Promise<Answer> {
  try {
    if ((await sessionUser()) !== me) return { status: 0, message: 'other_account' };
    const updated_at = new Date().toISOString();
    if (mode === 'update') {
      const r = await supabase.from('records').update({ data, updated_at }).eq('user_id', owner).eq('store', store).eq('id', id).eq('deleted', false).select('id').abortSignal(patience(false));
      if (!r.error && r.status && r.status < 300) return { status: r.status, code: r.data?.length ? SENT : GONE };
      return { status: r.status, code: r.error?.code, message: r.error?.message };
    }
    const r = await supabase
      .from('records')
      .upsert({ user_id: owner, store, id, data, deleted: false, updated_at }, { onConflict: 'user_id,store,id' })
      .abortSignal(patience(false));
    if (!r.error && r.status && r.status < 300) return { status: r.status, code: SENT };
    return { status: r.status, code: r.error?.code, message: r.error?.message };
  } catch (e) {
    return { status: 0, message: String(e) };
  }
}

/** What Realtime says changed in a records row: its new and old values (as far as they are sent). */
export type RecordChange = { new?: Record<string, unknown>; old?: Record<string, unknown> };

/** Calls `onChange` when the owner's records change (Realtime, RLS applies). Returns the stop function. */
export function watchOwner(owner: string, onChange: (change: RecordChange) => void, channel = `records:${owner}`): () => void {
  const ch = supabase
    .channel(channel)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `user_id=eq.${owner}` }, onChange)
    .subscribe();
  return () => void supabase.removeChannel(ch);
}

/* ---------- Chat ---------- */

export async function loadMessages(owner: string, thread: string): Promise<Message[]> {
  return check(
    await supabase.from('messages').select('id,owner_id,thread,author_id,body,remind_at,created_at,photo,edited_at,pinned,important').eq('owner_id', owner).eq('thread', thread).order('created_at').limit(500),
  ) as Message[];
}

/** Long enough for a weak network; after that it counts as unanswered, and goes again later. */
const patience = (photo: boolean) => giveUpAfter(photo ? 90_000 : 30_000);

/**
 * Sends one message of the outbox (lib/outboxStore.ts), under the id this device gave it: the database
 * keeps it once, however often it is sent. Its author follows the thread from then on. Never throws.
 */
export async function post(m: Pick<Outgoing, 'id' | 'me' | 'owner' | 'thread' | 'body' | 'remindAt'>, photo: Photo | null): Promise<Answer> {
  try {
    if (m.owner === m.me) await requireConsent();
    const of = (r: { status: number; error: { code?: string; message: string } | null }): Answer => ({ status: r.status, code: r.error?.code, message: r.error?.message });
    let r: Answer;
    if (photo) {
      const args = { p_owner: m.owner, p_thread: m.thread, p_body: m.body, p_data: photo.data, p_width: photo.width, p_height: photo.height, p_remind_at: m.remindAt };
      r = of(await supabase.rpc('send_photo', { ...args, p_id: m.id, p_author: m.me }).abortSignal(patience(true)));
      // A database that doesn't take ids yet.
      if (r.code === 'PGRST202') r = of(await supabase.rpc('send_photo', args).abortSignal(patience(true)));
    } else {
      const row = { owner_id: m.owner, thread: m.thread, author_id: m.me, body: m.body, remind_at: m.remindAt };
      r = of(await supabase.from('messages').insert({ id: m.id, ...row }).abortSignal(patience(false)));
      if (r.status === 403 && r.message?.includes('permission denied')) r = of(await supabase.from('messages').insert(row).abortSignal(patience(false)));
    }
    if (!r.code && (r.status ?? 0) < 300 && r.status) {
      await setFollow(m.me, m.owner, m.thread, true).catch(() => undefined);
      return { ...r, code: SENT };
    }
    return r;
  } catch (e) {
    return e instanceof ConsentNeeded ? { status: 403, message: 'consent_required' } : { status: 0, message: String(e) };
  }
}

const photos = new Map<string, Promise<Photo | null>>();
/** A message's photo, kept for the session once read. null: gone, or no longer readable. */
export function loadPhoto(messageId: string): Promise<Photo | null> {
  let p = photos.get(messageId);
  if (!p) {
    p = Promise.resolve(supabase.from('message_photos').select('data,width,height').eq('message_id', messageId).maybeSingle()).then(({ data, error }) => {
      if (error) {
        photos.delete(messageId);
        throw error;
      }
      return (data as Photo | null) ?? null;
    });
    photos.set(messageId, p);
  }
  return p;
}

export async function setReminder(id: string, remindAt: string | null) {
  check(await supabase.from('messages').update({ remind_at: remindAt }).eq('id', id));
}

/** Its author changes the words; the server notes when. */
export async function editMessage(id: string, body: string) {
  check(await supabase.from('messages').update({ body: body.trim() }).eq('id', id));
}

/** Pin or mark important, for everyone in the thread (anyone in it may). */
export async function flagMessage(id: string, flags: { pinned?: boolean; important?: boolean }) {
  check(await supabase.rpc('message_flag', { p_id: id, p_pinned: flags.pinned ?? null, p_important: flags.important ?? null }));
}

export async function deleteMessage(id: string) {
  check(await supabase.from('messages').delete().eq('id', id));
}

/* ---------- Suggestions ("/lait") ---------- */

export type Mark = { message_id: string; tag: string; state: 'added' | 'refused'; by_id: string };

export async function loadMarks(messageIds: string[]): Promise<Mark[]> {
  if (!messageIds.length) return [];
  return check(await supabase.from('message_marks').select('message_id,tag,state,by_id').in('message_id', messageIds)) as Mark[];
}

export async function setMark(me: string, owner: string, messageId: string, tag: string, state: Mark['state']) {
  if (owner === me) await requireConsent();
  check(await supabase.from('message_marks').insert({ message_id: messageId, tag, owner_id: owner, state, by_id: me }));
}

export async function clearMark(messageId: string, tag: string) {
  check(await supabase.from('message_marks').delete().eq('message_id', messageId).eq('tag', tag));
}

export async function isFollowing(me: string, owner: string, thread: string): Promise<boolean> {
  const rows = check(await supabase.from('thread_follows').select('thread').eq('user_id', me).eq('owner_id', owner).eq('thread', thread));
  return (rows as unknown[]).length > 0;
}

export async function setFollow(me: string, owner: string, thread: string, on: boolean) {
  if (on) {
    if (owner === me) await requireConsent();
    const { error } = await supabase.from('thread_follows').insert({ user_id: me, owner_id: owner, thread });
    // Already following.
    if (error && (error as { code?: string }).code !== '23505') throw error;
  } else check(await supabase.from('thread_follows').delete().eq('user_id', me).eq('owner_id', owner).eq('thread', thread));
}

export function watchThread(owner: string, thread: string, onChange: () => void): () => void {
  const ch = supabase
    .channel(`messages:${owner}:${thread}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `owner_id=eq.${owner}` }, (p) => {
      const row = (p.new ?? p.old) as { thread?: string } | undefined;
      // Deletes carry only the id: refresh on those too.
      if (!row?.thread || row.thread === thread) onChange();
    })
    // A suggestion added or refused, here or in another of the owner's threads.
    .on('postgres_changes', { event: '*', schema: 'public', table: 'message_marks', filter: `owner_id=eq.${owner}` }, () => onChange())
    .subscribe();
  return () => void supabase.removeChannel(ch);
}
