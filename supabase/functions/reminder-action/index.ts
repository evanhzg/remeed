// remeed reminder-action: "Fait" and "Plus tard" tapped in a notification, with the app closed.
// POST { token, action: 'done' | 'later', endpoint } from the service worker (public/sw.js).
//
// The token (lib/actionToken.ts) was signed by the push function for one account, one reminder,
// one ring and one device; it expires within hours. It is honoured only if the device that sends
// it is still subscribed to that account, and only once (push_log). Then the same records the
// app would write are written (lib/reminderAction.ts), and the account's devices pull them.
// Nothing else can be read or written through it.
// "Tout va bien ?" (lib/checkinToken.ts): 'arrived', 'check-ok' and 'check-help', with a token of their own
// for one question and one device.
// Deploy with JWT verification off: the service worker has no session, the token is the credential.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { actionSecret, redeem } from './_shared/actionToken.ts';
import { readCheckin } from './_shared/checkinToken.ts';
import { mayStore } from './_shared/mayStore.ts';
import { isAction, planAction } from './_shared/reminderAction.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

type Rec = { store: string; id: string; data: Record<string, unknown> };

const uid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);

const CHECKIN: Record<string, 'ok' | 'help' | null> = { arrived: null, 'check-ok': 'ok', 'check-help': 'help' };

async function checkin(secret: string, body: { token?: unknown; action?: unknown; endpoint?: unknown }) {
  const c = await readCheckin(secret, body.token, body.endpoint, Date.now());
  if (!c) return json({ error: 'refused' }, 403);
  // Signed out, or notifications turned off, on that device: the token is dead with it.
  const { data: sub, error } = await db.from('push_subscriptions').select('user_id').eq('endpoint', body.endpoint as string).maybeSingle();
  if (error) throw error;
  if (sub?.user_id !== c.u) return json({ error: 'refused' }, 403);
  const state = CHECKIN[body.action as string];
  if (!state) {
    const { error } = await db.from('checkins').update({ arrived_at: new Date().toISOString() }).eq('id', c.q).eq('person_id', c.u).is('arrived_at', null);
    if (error) throw error;
    return json({ status: 'ok' });
  }
  const r = await db.rpc('checkin_answer_as', { p_me: c.u, p_id: c.q, p_state: state, p_note: null });
  // Not agreed to online storage: the app says what is possible instead.
  if (r.error?.message.includes('consent_required')) return json({ error: 'consent' }, 403);
  if (r.error) throw r.error;
  return json({ status: r.data });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  try {
    const text = await req.text();
    if (text.length > 4096) return json({ error: 'invalid' }, 400);
    const body = (() => {
      try {
        return JSON.parse(text) as { token?: unknown; action?: unknown; endpoint?: unknown };
      } catch {
        return null;
      }
    })();
    const asked = typeof body?.action === 'string' && Object.hasOwn(CHECKIN, body.action);
    if (!body || (!asked && !isAction(body.action))) return json({ error: 'invalid' }, 400);
    const secret = await actionSecret({ PUSH_ACTION_SECRET: Deno.env.get('PUSH_ACTION_SECRET'), SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') });
    if (!secret) return json({ error: 'unavailable' }, 503);

    if (asked) return await checkin(secret, body);
    if (!isAction(body.action)) return json({ error: 'invalid' }, 400);

    let tz = 'Europe/Paris';
    const now = Date.now();
    const v = await redeem({
      secret,
      token: body.token,
      endpoint: body.endpoint,
      now,
      ownerOf: async (endpoint) => {
        const { data, error } = await db.from('push_subscriptions').select('user_id,tz').eq('endpoint', endpoint).maybeSingle();
        if (error) throw error;
        if (data?.tz) tz = data.tz as string;
        const user = (data?.user_id as string | undefined) ?? null;
        // No consent to online storage: nothing is written, the token isn't spent, and the phone opens the app instead.
        return user && (await mayStore(db, user)) ? user : null;
      },
      spend: async (userId, key) => {
        const { error } = await db.from('push_log').insert({ user_id: userId, key });
        if (!error) return true;
        if (error.code === '23505') return false;
        throw error;
      },
    });
    if (!v.ok) return json({ error: v.why }, v.why === 'malformed' ? 400 : 403);
    const { u: userId, r: reminderId, o: occurrence } = v.claims;

    const recs = () => db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false);
    const reminderRow = await recs().eq('store', 'reminder').eq('id', reminderId).maybeSingle();
    if (reminderRow.error) throw reminderRow.error;
    const reminder = (reminderRow.data as Rec | null)?.data ?? null;
    const itemId = typeof reminder?.itemId === 'string' ? reminder.itemId : null;
    const kind = reminder?.kind;
    const since = new Date(now - 2 * 86_400_000).toISOString();
    const [items, moves, entries] = await Promise.all([
      itemId ? recs().eq('store', 'item').eq('id', itemId) : Promise.resolve({ data: [], error: null }),
      itemId ? recs().eq('store', 'move').eq('data->>reminderId', reminderId).eq('data->>occurrence', occurrence) : Promise.resolve({ data: [], error: null }),
      // A ring answered by the log (basal, glucose) is no longer waiting.
      kind === 'basal' || kind === 'check' ? recs().eq('store', 'entry').in('data->>kind', ['insulin', 'glucose']).gte('data->>at', since) : Promise.resolve({ data: [], error: null }),
    ]);
    for (const r of [items, moves, entries]) if (r.error) throw r.error;
    const of = (r: { data: unknown }) => ((r.data ?? []) as Rec[]).map((x) => x.data);

    const result = planAction({
      action: body.action,
      claims: v.claims,
      now,
      tz,
      // deno-lint-ignore no-explicit-any
      reminder: reminder as any,
      // deno-lint-ignore no-explicit-any
      items: of(items) as any,
      // deno-lint-ignore no-explicit-any
      moves: of(moves) as any,
      // deno-lint-ignore no-explicit-any
      entries: of(entries) as any,
      moveId: uid(),
    });
    if (result.status !== 'ok') return json({ status: result.status });

    // Newer than what is stored, so the devices take it (records_before_write keeps the newest).
    const updated_at = new Date().toISOString();
    // The dose out of the stock first, counted by the database: someone of the circle may be changing it too.
    const move = result.writes.find((w) => w.store === 'move')?.data as { id: string; itemId: string; delta: number } | undefined;
    if (move) {
      const { error } = await db.rpc('stock_change', { p_owner: userId, p_item: move.itemId, p_delta: move.delta, p_move: move });
      // The item went meanwhile: the reminder is done all the same.
      if (error && error.code !== 'P0002') throw error;
    }
    const rows = result.writes.filter((w) => w.store === 'reminder').map((w) => ({ user_id: userId, store: w.store, id: w.id, data: w.data, deleted: false, updated_at }));
    const { error } = await db.from('records').upsert(rows, { onConflict: 'user_id,store,id' });
    if (error) throw error;
    return json({ status: 'ok', ...(result.open ? { open: result.open } : {}) });
  } catch (e) {
    console.error('reminder-action failed', (e as Error).message);
    return json({ error: 'server' }, 500);
  }
});
