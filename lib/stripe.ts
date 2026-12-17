// Stripe, the pure parts: checking that a webhook really comes from Stripe, and
// what each event means for the plan. Used by supabase/functions/design.

/** Older than this, a signed call may be a replay. */
const TOLERANCE_S = 300;

async function hmacHex(secret: string, text: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Same time whatever differs. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** The "Stripe-Signature" header, against the exact body received: "t=…,v1=…" (several v1 while a secret is being changed). */
export async function signatureOk(body: string, header: string | null, secret: string, now = Date.now()): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header.split(',').map((p) => p.trim().split('=') as [string, string]);
  const t = parts.find(([k]) => k === 't')?.[1] ?? '';
  if (!/^\d+$/.test(t) || Math.abs(now / 1000 - Number(t)) > TOLERANCE_S) return false;
  const want = await hmacHex(secret, `${t}.${body}`);
  return parts.some(([k, v]) => k === 'v1' && same(v ?? '', want));
}

/** Marks our own sessions: the same Stripe account may sell other things. */
export const PRODUCT = 'remeed-design';
/** In euros, all taxes included: what French law asks of a price shown to consumers. */
export const PRICE = { amount: 499, currency: 'eur' } as const;

/** Where the payment page may send the person back. */
const ORIGINS = ['https://remeed.fr', 'https://dev.remeed.fr'];
export const originOf = (header: string | null): string => (header && ORIGINS.includes(header) ? header : ORIGINS[0]);

/** Real money only during the sale, test cards only for testers before it: a test card must never buy a plan on sale. */
export function canOrder(key: string, selling: boolean, tester: boolean): boolean {
  if (/^(sk|rk)_live_/.test(key)) return selling;
  if (/^(sk|rk)_test_/.test(key)) return !selling && tester;
  return false;
}

export type Outcome = { kind: 'paid'; session: string; intent: string | null; user: string; amount: number; currency: string } | { kind: 'refunded'; intent: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What an event changes; null for everything that isn't ours or isn't settled. */
export function outcomeOf(event: unknown): Outcome {
  const e = event as { type?: string; data?: { object?: Record<string, unknown> } } | null;
  const o = e?.data?.object;
  if (!o) return null;
  if (e.type === 'checkout.session.completed' || e.type === 'checkout.session.async_payment_succeeded') {
    const meta = o.metadata as Record<string, string> | undefined;
    const user = o.client_reference_id;
    if (meta?.product !== PRODUCT || o.payment_status !== 'paid' || typeof o.id !== 'string' || typeof user !== 'string' || !UUID.test(user)) return null;
    return { kind: 'paid', session: o.id, intent: typeof o.payment_intent === 'string' ? o.payment_intent : null, user, amount: Number(o.amount_total) || 0, currency: String(o.currency ?? '') };
  }
  // A partial refund keeps the year.
  if (e.type === 'charge.refunded' && o.refunded === true && typeof o.payment_intent === 'string') return { kind: 'refunded', intent: o.payment_intent };
  return null;
}

/** The form Stripe expects for a one-off payment of one year. */
export function checkoutForm(user: string, origin: string, lang: 'fr' | 'en'): URLSearchParams {
  return new URLSearchParams({
    mode: 'payment',
    // Cards, with Apple Pay and Google Pay. Pay-later and bank schemes make no sense at this price.
    'allowed_payment_method_types[0]': 'card',
    client_reference_id: user,
    'metadata[product]': PRODUCT,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': PRICE.currency,
    'line_items[0][price_data][unit_amount]': String(PRICE.amount),
    'line_items[0][price_data][product_data][name]': lang === 'fr' ? 'remeed design, 1 an' : 'remeed design, 1 year',
    locale: lang,
    success_url: `${origin}/design?paid=1`,
    cancel_url: `${origin}/design`,
  });
}
