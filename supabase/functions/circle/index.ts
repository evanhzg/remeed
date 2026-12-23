// remeed circle: invitations to the owner's sharing circle.
// POST { action, ... }:
//   invite.create {role, scopes}            signed in → { code, expires_at } (the code is shown once; only its SHA-256 is kept)
//   invite.peek   {code}                    anyone    → { owner_name, role, scopes, expires_at } for a usable code
//   invite.accept {code}                    signed in → joins the owner's circle
//   Answers { error: 'consent' } to invite.create when the owner has not agreed to online storage: there is nothing to share.
//   Joining needs no consent: what a member sees is stored under the owner's.
//   Answers { error: 'minor' } when one of the two is a minor and no tutor said yes (20270106000000_tutors.sql).
//   Answers { error: 'full' } when the owner's circle has no room (20261224000000_design.sql).
//   invite.signup {code, email, password, name}  anyone → creates the account (public sign-ups are off) and joins
// Bad codes are limited per IP (5 an hour). A failed sign-up never says whether the email exists.
// Deploy with JWT verification off: the function checks the caller itself.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { mayStore } from './_shared/mayStore.ts';
import { canSignUp, cleanScopes, isInviteCode, NAME_MAX } from './_shared/circle.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const BAD_PER_HOUR = 5;
const PENDING_MAX = 20;

async function sha256(s: string) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The caller's IP, salted and hashed: enough to count bad codes, nothing to keep. */
async function ipHash(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  return sha256(`${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!.slice(-16)}:${ip}`);
}

async function limited(ip: string) {
  const { count, error } = await db
    .from('invite_attempts')
    .select('ip_hash', { count: 'exact', head: true })
    .eq('ip_hash', ip)
    .gte('at', new Date(Date.now() - 3_600_000).toISOString());
  if (error) throw error;
  return (count ?? 0) >= BAD_PER_HOUR;
}

async function bad(ip: string) {
  await db.from('invite_attempts').insert({ ip_hash: ip });
  // Housekeeping: attempts are only needed for an hour.
  await db.from('invite_attempts').delete().lt('at', new Date(Date.now() - 86_400_000).toISOString());
  return json({ error: 'invalid' }, 404);
}

async function caller(req: Request) {
  const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  return data.user ?? null;
}

type Invite = { owner_id: string; role: string; scopes: string[]; expires_at: string; used_at: string | null };

async function usable(code: string): Promise<Invite | null> {
  const { data, error } = await db.from('invites').select('owner_id,role,scopes,expires_at,used_at').eq('code_hash', await sha256(code)).maybeSingle();
  if (error) throw error;
  const inv = data as Invite | null;
  return inv && !inv.used_at && Date.parse(inv.expires_at) > Date.now() ? inv : null;
}

async function ownerName(id: string) {
  const { data } = await db.from('profiles').select('name').eq('user_id', id).maybeSingle();
  return (data?.name as string | undefined) ?? null;
}

async function claim(code: string, userId: string) {
  const { data, error } = await db.rpc('claim_invite', { p_hash: await sha256(code), p_user: userId });
  if (error?.message === 'circle_full') return 'full';
  if (error?.message === 'minor_needs_tutor') return 'minor';
  if (error) throw error;
  return data as { owner_id: string; role: string; scopes: string[] } | null;
}

/** Can the owner take in one more person? */
async function room(owner: string) {
  const { data, error } = await db.rpc('circle_room', { p_owner: owner });
  if (error) throw error;
  return data as boolean;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action;

    if (action === 'invite.create') {
      const user = await caller(req);
      if (!user) return json({ error: 'unauthorized' }, 401);
      const role = body.role === 'editor' ? 'editor' : body.role === 'viewer' ? 'viewer' : null;
      const scopes = cleanScopes(Array.isArray(body.scopes) ? body.scopes : []);
      if (!role || !scopes.length) return json({ error: 'form' }, 400);
      if (!(await mayStore(db, user.id))) return json({ error: 'consent' }, 403);
      const { count } = await db
        .from('invites')
        .select('code_hash', { count: 'exact', head: true })
        .eq('owner_id', user.id)
        .is('used_at', null)
        .gt('expires_at', new Date().toISOString());
      if ((count ?? 0) >= PENDING_MAX) return json({ error: 'too_many' }, 429);
      if (!(await room(user.id))) return json({ error: 'full' }, 403);
      const code = newCode();
      const { data, error } = await db.from('invites').insert({ code_hash: await sha256(code), owner_id: user.id, role, scopes }).select('expires_at').single();
      if (error?.message === 'minor_needs_tutor') return json({ error: 'minor' }, 403);
      if (error) throw error;
      return json({ code, expires_at: data.expires_at });
    }

    if (action !== 'invite.peek' && action !== 'invite.accept' && action !== 'invite.signup') return json({ error: 'action' }, 400);

    const ip = await ipHash(req);
    if (await limited(ip)) return json({ error: 'rate' }, 429);
    const code = body.code;
    if (!isInviteCode(code)) return bad(ip);

    if (action === 'invite.peek') {
      const inv = await usable(code);
      if (!inv) return bad(ip);
      return json({ owner_name: await ownerName(inv.owner_id), role: inv.role, scopes: cleanScopes(inv.scopes), expires_at: inv.expires_at });
    }

    if (action === 'invite.accept') {
      const user = await caller(req);
      if (!user) return json({ error: 'unauthorized' }, 401);
      const got = await claim(code, user.id);
      if (got === 'full' || got === 'minor') return json({ error: got }, 403);
      if (!got) return bad(ip);
      return json({ ok: true, owner_id: got.owner_id, owner_name: await ownerName(got.owner_id), role: got.role, scopes: got.scopes });
    }

    // invite.signup
    const form = { name: String(body.name ?? ''), email: String(body.email ?? ''), password: String(body.password ?? '') };
    const inv = await usable(code);
    if (!inv) return bad(ip);
    if (!(await room(inv.owner_id))) return json({ error: 'full' }, 403);
    if (!canSignUp(form)) return json({ error: 'form' }, 400);
    const { data: made, error: createError } = await db.auth.admin.createUser({
      email: form.email.trim(),
      password: form.password,
      email_confirm: true,
      // Lets it past the sign-up hook (20261229000000_signup_hook.sql): an invitation vouches for it. Only the server can set app_metadata.
      app_metadata: { invited: true },
      user_metadata: { name: form.name.trim().slice(0, NAME_MAX) },
    });
    // Same answer whatever went wrong, so it can't tell whether the email has an account.
    if (createError || !made.user) return json({ error: 'signup' }, 400);
    const got = await claim(code, made.user.id);
    if (!got || got === 'full' || got === 'minor') {
      // Someone used the code, or took the last place, in between: undo the account.
      await db.auth.admin.deleteUser(made.user.id);
      return got ? json({ error: got }, 403) : bad(ip);
    }
    await db.from('profiles').upsert({ user_id: made.user.id, name: form.name.trim().slice(0, NAME_MAX) });
    return json({ ok: true, owner_id: got.owner_id, owner_name: await ownerName(got.owner_id), role: got.role, scopes: got.scopes });
  } catch (e) {
    console.error(e);
    return json({ error: 'server' }, 500);
  }
});
