// The iOS widget's feed: GET with header x-widget-token → the account's summary
// (lib/widgetFeed.ts). Only the token's SHA-256 is stored (widget_tokens).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildFeed } from './_shared/widgetFeed.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function sha256(s: string) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

type Rec = { store: string; id: string; data: Record<string, unknown> };

Deno.serve(async (req) => {
  try {
    const token = req.headers.get('x-widget-token') ?? '';
    if (token.length < 32 || token.length > 128) return json({ error: 'unauthorized' }, 401);
    const { data: row } = await db.from('widget_tokens').select('user_id,tz,lang').eq('hash', await sha256(token)).maybeSingle();
    if (!row) return json({ error: 'unauthorized' }, 401);
    const userId = row.user_id as string;

    const now = Date.now();
    const days = (n: number) => new Date(now - n * 86_400_000).toISOString();
    const base = () => db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false);
    const [rest, entries, cgm, checks, moves] = await Promise.all([
      base().in('store', ['reminder', 'item', 'settings', 'goal', 'step']),
      // 15 days: insulin use per day is averaged over the last 14.
      // Newest first: a read is capped at 1000 rows, and the pump adds up to some 50 a day.
      base().eq('store', 'entry').gte('data->>at', days(15)).order('data->>at', { ascending: false }),
      // 3 h for the sparkline.
      // A day: the curve is the last 3 h of it, the time in range all of it.
      base().eq('store', 'cgm').gte('data->>at', new Date(now - 24 * 3_600_000).toISOString()),
      // Only when the last check-in was: what it says never leaves the account.
      db.from('records').select('at:data->>at').eq('user_id', userId).eq('deleted', false).eq('store', 'track').eq('data->>kind', 'check').order('data->>at', { ascending: false }).limit(1),
      // Stock history, newest first: what is left is estimated from it.
      base().eq('store', 'move').order('data->>at', { ascending: false }).limit(1000),
    ]);
    for (const r of [rest, entries, cgm, checks, moves]) if (r.error) throw r.error;
    const all = [...(rest.data as Rec[]), ...(entries.data as Rec[]), ...(cgm.data as Rec[]), ...(moves.data as Rec[])];
    const of = (store: string) => all.filter((r) => r.store === store).map((r) => r.data);
    const setting = (id: string) => all.find((r) => r.store === 'settings' && r.id === id)?.data;

    const feed = buildFeed({
      now,
      tz: row.tz as string,
      lang: row.lang as 'fr' | 'en',
      // deno-lint-ignore no-explicit-any
      reminders: of('reminder') as any,
      // deno-lint-ignore no-explicit-any
      items: of('item') as any,
      // deno-lint-ignore no-explicit-any
      moves: of('move') as any,
      // deno-lint-ignore no-explicit-any
      entries: of('entry') as any,
      // deno-lint-ignore no-explicit-any
      readings: of('cgm') as any,
      // deno-lint-ignore no-explicit-any
      settings: setting('diabetes') as any,
      // deno-lint-ignore no-explicit-any
      goals: of('goal') as any,
      // deno-lint-ignore no-explicit-any
      steps: of('step') as any,
      // deno-lint-ignore no-explicit-any
      carelink: setting('carelink') as any,
      prefs: setting('widget'),
      // deno-lint-ignore no-explicit-any
      care: setting('care') as any,
      lastCheck: (checks.data as { at: string }[])[0]?.at,
    });
    await db.from('widget_tokens').update({ last_used_at: new Date(now).toISOString() }).eq('hash', await sha256(token));
    return json(feed);
  } catch (e) {
    console.error(e);
    return json({ error: 'server' }, 500);
  }
});
