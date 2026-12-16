// remeed push: every 5 minutes (pg_cron, with x-cron-secret) it sends each
// account the notifications due now; with a signed-in user's token it sends
// that user a test notification. The planning logic is lib/pushPlan.ts,
// copied into _shared/ by scripts/build-push-function.sh before deploying.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { planPushes, type Push } from './_shared/pushPlan.ts';

type Sub = { endpoint: string; user_id: string; p256dh: string; auth: string; tz: string; lang: 'fr' | 'en' };
type Rec = { store: string; id: string; data: Record<string, unknown> };

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function send(sub: Sub, p: Push): Promise<boolean> {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify({ title: p.title, body: p.body, url: p.url, tag: p.key }),
      { TTL: 3600, urgency: 'high' },
    );
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    // The phone dropped this subscription (app removed, permission revoked).
    if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    console.error('push failed', status, (e as Error).message);
    return false;
  }
}

async function load(userId: string) {
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const since = ago(2);
  const [rest, entries, insulin, restocks] = await Promise.all([
    db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false).in('store', ['reminder', 'item', 'settings']),
    db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false).eq('store', 'entry').gte('data->>at', since),
    // Older insulin doses only: stock usage is averaged over 14 days of the log.
    db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false).eq('store', 'entry').eq('data->>kind', 'insulin').gte('data->>at', ago(15)).lt('data->>at', since).or('data->>auto.is.null,data->>insulin.eq.rapid').order('data->>at', { ascending: false }),
    // Newest first (a move's `at` is epoch ms, always 13 digits, so text order works).
    db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false).eq('store', 'move').eq('data->>reason', 'restock').order('data->>at', { ascending: false }).limit(1000),
  ]);
  if (rest.error) throw rest.error;
  if (entries.error) throw entries.error;
  if (insulin.error) throw insulin.error;
  if (restocks.error) throw restocks.error;
  const all = [rest, entries, insulin, restocks].flatMap((r) => r.data as Rec[]);
  const of = (store: string) => all.filter((r) => r.store === store).map((r) => r.data);
  return {
    reminders: of('reminder'),
    items: of('item'),
    entries: of('entry'),
    moves: of('move'),
    settings: all.find((r) => r.store === 'settings' && r.id === 'diabetes')?.data,
  };
}

async function scan() {
  const { data, error } = await db.from('push_subscriptions').select('endpoint,user_id,p256dh,auth,tz,lang');
  if (error) throw error;
  const byUser = new Map<string, Sub[]>();
  for (const s of data as Sub[]) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
  let sent = 0;
  for (const [userId, subs] of byUser) {
    const d = await load(userId);
    // deno-lint-ignore no-explicit-any
    const pushes = planPushes({ now: Date.now(), tz: subs[0].tz, lang: subs[0].lang, ...(d as any) });
    for (const p of pushes) {
      // The log's primary key makes each notification go out once.
      const { error: dup } = await db.from('push_log').insert({ user_id: userId, key: p.key });
      if (dup) continue;
      for (const s of subs) if (await send(s, p)) sent++;
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const secret = Deno.env.get('PUSH_CRON_SECRET');
    if (secret && req.headers.get('x-cron-secret') === secret) return json({ sent: await scan() });

    // A test from the app: send one notification to the caller's own devices.
    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
    const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
    if (!data.user) return json({ error: 'unauthorized' }, 401);
    const { data: subs, error } = await db.from('push_subscriptions').select('endpoint,user_id,p256dh,auth,tz,lang').eq('user_id', data.user.id);
    if (error) throw error;
    let sent = 0;
    for (const s of subs as Sub[]) {
      const fr = s.lang !== 'en';
      const ok = await send(s, {
        key: `test:${Date.now()}`,
        title: 'remeed',
        body: fr ? 'Les notifications marchent sur cet appareil.' : 'Notifications work on this device.',
        url: '/remeed/',
      });
      if (ok) sent++;
    }
    return json({ sent, devices: subs.length });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
