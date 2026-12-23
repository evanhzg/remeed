// Deletes the signed-in account and, by cascade, everything stored online for
// it: records, messages and their photos, shares, invitations, notification subscriptions and
// log, sensor and CareLink links, widgets, consents. A payment stays, without its account.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
  const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
  if (!data.user) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => ({}));
  if (body.action !== 'delete' || body.confirm !== data.user.id) return json({ error: 'confirm' }, 400);
  const { error } = await db.auth.admin.deleteUser(data.user.id);
  if (error) {
    console.error(error);
    return json({ error: 'server' }, 500);
  }
  // What the cascade can't see: other people's notification log names the account in its keys. The account is gone either way.
  const { error: traces } = await db.rpc('forget_traces', { p_user: data.user.id });
  if (traces) console.error('forget_traces', traces.message);
  return json({ ok: true });
});
