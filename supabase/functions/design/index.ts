// "remeed design": opens the payment page, and records what Stripe says of it.
// POST { action: 'checkout', lang } signed in → { url } (Stripe's own page; no card ever reaches remeed)
// POST with a Stripe-Signature header → webhook: a paid session adds a year, a full refund takes it back.
// POST { action: 'withdraw' } signed in → { at } takes the last order back, in full (20 days)
// Closed until app_config.design.selling is true and both secrets are set; before that, testers
// (app_config.design.testers) can order with test cards.
// Deploy with JWT verification off: the function checks the caller itself.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { canOrder, checkoutForm, originOf, outcomeOf, signatureOk } from './_shared/stripe.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
const HOOK = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-remeed-client' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Pinned: the shape of requests and answers only changes when we change this, after trying it.
const VERSION = '2026-11-18.endive';
const stripe = (path: string, body: URLSearchParams, headers: Record<string, string> = {}) =>
  fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': VERSION, ...headers },
    body,
  });

async function withdraw(user: string) {
  const { data, error } = await db.rpc('design_withdrawable', { p_user: user });
  if (error) throw error;
  const order = (data as { session: string; intent: string }[])[0];
  if (!order) return json({ error: 'nothing' }, 409);
  // Same key for the same order: asking twice never refunds twice.
  const res = await stripe('refunds', new URLSearchParams({ payment_intent: order.intent, reason: 'requested_by_customer' }), { 'Idempotency-Key': `withdraw-${order.session}` });
  if (!res.ok) {
    const e = (await res.json())?.error;
    if (e?.code !== 'charge_already_refunded') {
      console.error('stripe refund', res.status, e?.type, e?.code);
      return json({ error: 'server' }, 502);
    }
  }
  // The webhook says the same a moment later: the year is taken back once.
  const { error: taken } = await db.rpc('design_refunded', { p_intent: order.intent });
  if (taken) throw taken;
  return json({ at: new Date().toISOString() });
}

async function webhook(req: Request) {
  const body = await req.text();
  if (!(await signatureOk(body, req.headers.get('stripe-signature'), HOOK))) return json({ error: 'signature' }, 400);
  const out = outcomeOf(JSON.parse(body));
  if (!out) return json({ ok: true, ignored: true });
  // An error answers 500: Stripe then sends the event again.
  const { data, error } =
    out.kind === 'paid'
      ? await db.rpc('design_paid', { p_session: out.session, p_intent: out.intent, p_user: out.user, p_amount: out.amount, p_currency: out.currency })
      : await db.rpc('design_refunded', { p_intent: out.intent });
  if (error) throw error;
  return json({ ok: true, changed: data });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  try {
    if (req.headers.has('stripe-signature')) return await webhook(req);

    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
    const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
    if (!data.user) return json({ error: 'unauthorized' }, 401);
    const body = await req.json().catch(() => ({}));
    if (body.action === 'withdraw') return await withdraw(data.user.id);
    if (body.action !== 'checkout') return json({ error: 'action' }, 400);
    const [selling, tester] = await Promise.all([db.rpc('design_selling'), db.rpc('design_tester', { p_user: data.user.id })]);
    if (selling.error || tester.error) throw selling.error ?? tester.error;
    // Without the webhook's secret a payment could never be counted: closed too.
    if (!HOOK || !canOrder(KEY, selling.data === true, tester.data === true)) return json({ error: 'closed' }, 503);
    const res = await stripe('checkout/sessions', checkoutForm(data.user.id, originOf(req.headers.get('origin')), body.lang === 'en' ? 'en' : 'fr'));
    const session = await res.json();
    if (!res.ok || typeof session.url !== 'string') {
      console.error('stripe', res.status, session?.error?.type, session?.error?.code);
      return json({ error: 'server' }, 502);
    }
    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    return json({ error: 'server' }, 500);
  }
});
