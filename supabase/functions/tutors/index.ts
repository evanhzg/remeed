// remeed tutors: the two things about a Meedling (a minor's account) the database can't do alone, making
// an account and opening a session on it. Every rule is in 20270106000000_tutors.sql; see docs/TUTORS.md.
// CLOSED until a legal review: while public.tutors_open() is false, every action answers { error: 'closed' }.
// POST { action, ... }:
//   create {name, birth, follow, text, consent}  a tutor, signed in → { minor, id, code, expires_at }
//   peek   {code}   anyone → what the code is for: { kind, tutor, minor, handover, band, birth, expires_at }
//   open   {code}   anyone → { token_hash, type, name, tutor, follow }: the phone trades it for a session, once
// Wrong codes are limited per IP (5 an hour), with those of the invitations. A code is never logged.
// Deploy with JWT verification off: the child's phone has no account yet, and the function checks the caller.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const BAD_PER_HOUR = 5;

/** As in the circle function: the caller's IP, salted and hashed, enough to count bad codes. */
async function ipHash(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!.slice(-16)}:${ip}`)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function limited(ip: string) {
  const { count, error } = await db.from('invite_attempts').select('ip_hash', { count: 'exact', head: true }).eq('ip_hash', ip).gte('at', new Date(Date.now() - 3_600_000).toISOString());
  if (error) throw error;
  return (count ?? 0) >= BAD_PER_HOUR;
}

async function bad(ip: string) {
  await db.from('invite_attempts').insert({ ip_hash: ip });
  await db.from('invite_attempts').delete().lt('at', new Date(Date.now() - 86_400_000).toISOString());
  return json({ error: 'invalid' }, 404);
}

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data as T;
}

const whole = (v: unknown) => (Number.isInteger(v) ? (v as number) : null);

async function create(req: Request, body: Record<string, unknown>) {
  const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
  const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
  if (!data.user) return json({ error: 'unauthorized' }, 401);
  const no = await rpc<string | null>('meedling_may_create', { p_tutor: data.user.id });
  if (no) return json({ error: no }, 403);
  const birth = String(body.birth ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || Number.isNaN(Date.parse(birth))) return json({ error: 'age' }, 400);
  // An address nobody can receive at (.invalid is reserved), and no password: only a tutor's code opens it.
  const { data: made, error } = await db.auth.admin.createUser({
    email: `${crypto.randomUUID()}@meedling.invalid`,
    email_confirm: true,
    app_metadata: { invited: true, meedling: true }, // `invited`: past the sign-up hook, as for an invitation
  });
  if (error || !made.user) throw error ?? new Error('no account');
  try {
    const got = await rpc<{ error?: string }>('meedling_create', {
      p_tutor: data.user.id,
      p_child: made.user.id,
      p_name: String(body.name ?? '').slice(0, 60),
      p_birth: birth,
      p_follow: Array.isArray(body.follow) ? body.follow.filter((f) => typeof f === 'string').slice(0, 20) : [],
      p_text: whole(body.text),
      p_consent: whole(body.consent),
    });
    if (!got.error) return json(got);
    await db.auth.admin.deleteUser(made.user.id);
    return json(got, 400);
  } catch (e) {
    await db.auth.admin.deleteUser(made.user.id);
    throw e;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  try {
    if (!(await rpc<boolean>('tutors_open'))) return json({ error: 'closed' }, 403);
    const body = await req.json().catch(() => ({}));
    if (body.action === 'create') return await create(req, body);
    if (body.action !== 'peek' && body.action !== 'open') return json({ error: 'action' }, 400);

    const ip = await ipHash(req);
    if (await limited(ip)) return json({ error: 'rate' }, 429);
    const code = typeof body.code === 'string' ? body.code.slice(0, 40) : '';
    if (body.action === 'peek') {
      const seen = await rpc<object | null>('tutor_code_peek', { p_code: code });
      return seen ? json(seen) : bad(ip);
    }
    const got = await rpc<{ email: string; name: string; tutor: string; follow: string[] } | null>('meedling_open', { p_code: code });
    if (!got) return bad(ip);
    // A one-time link for that address, sent to nobody: only its hash goes to the phone that had the code.
    const { data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email: got.email });
    if (error) throw error;
    return json({ token_hash: data.properties.hashed_token, type: data.properties.verification_type, name: got.name, tutor: got.tutor, follow: got.follow });
  } catch (e) {
    console.error('tutors', (e as { code?: string }).code ?? '', (e as Error).message);
    return json({ error: 'server' }, 500);
  }
});
