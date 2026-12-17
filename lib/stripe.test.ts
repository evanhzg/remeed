import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canOrder, checkoutForm, originOf, outcomeOf, signatureOk } from './stripe';

const NOW = 1_797_500_000_000;
const t = NOW / 1000;
const sign = (body: string, secret: string, at = t) => createHmac('sha256', secret).update(`${at}.${body}`).digest('hex');
const user = '7c1f4f0e-6d0a-4a52-9f0c-0d6b6b8f2a11';

describe('signature', () => {
  const body = '{"a":"é"}';
  it('takes a genuine call, also while the secret is being changed', async () => {
    expect(await signatureOk(body, `t=${t},v1=${sign(body, 's')}`, 's', NOW)).toBe(true);
    expect(await signatureOk(body, `t=${t},v1=${sign(body, 'old')},v1=${sign(body, 's')}`, 's', NOW)).toBe(true);
  });
  it('refuses another body, secret, an old call, and a missing or odd header', async () => {
    expect(await signatureOk(`${body} `, `t=${t},v1=${sign(body, 's')}`, 's', NOW)).toBe(false);
    expect(await signatureOk(body, `t=${t},v1=${sign(body, 'x')}`, 's', NOW)).toBe(false);
    expect(await signatureOk(body, `t=${t - 301},v1=${sign(body, 's', t - 301)}`, 's', NOW)).toBe(false);
    for (const h of [null, '', 'v1=', `t=${t}`, `t=${t},v0=${sign(body, 's')}`, 't=abc,v1=1']) expect(await signatureOk(body, h, 's', NOW)).toBe(false);
    expect(await signatureOk(body, `t=${t},v1=${sign(body, '')}`, '', NOW)).toBe(false);
  });
});

describe('events', () => {
  const session = { id: 'cs_1', payment_status: 'paid', payment_intent: 'pi_1', client_reference_id: user, metadata: { product: 'remeed-design' }, amount_total: 499, currency: 'eur' };
  const ev = (type: string, object: object) => ({ type, data: { object } });
  it('a paid session of ours gives a year', () => {
    expect(outcomeOf(ev('checkout.session.completed', session))).toEqual({ kind: 'paid', session: 'cs_1', intent: 'pi_1', user, amount: 499, currency: 'eur' });
    expect(outcomeOf(ev('checkout.session.async_payment_succeeded', session))?.kind).toBe('paid');
  });
  it('nothing else does', () => {
    for (const o of [{ ...session, payment_status: 'unpaid' }, { ...session, metadata: {} }, { ...session, client_reference_id: 'x' }, { ...session, client_reference_id: null }]) expect(outcomeOf(ev('checkout.session.completed', o))).toBeNull();
    expect(outcomeOf(ev('checkout.session.expired', session))).toBeNull();
    expect(outcomeOf(null)).toBeNull();
  });
  it('a full refund takes it back, a partial one does not', () => {
    expect(outcomeOf(ev('charge.refunded', { refunded: true, payment_intent: 'pi_1' }))).toEqual({ kind: 'refunded', intent: 'pi_1' });
    expect(outcomeOf(ev('charge.refunded', { refunded: false, payment_intent: 'pi_1' }))).toBeNull();
  });
});

it('asks for one payment of 4.99, not a subscription, and sends no email', () => {
  const f = checkoutForm(user, 'https://remeed.fr', 'fr');
  expect(f.get('mode')).toBe('payment');
  expect(f.getAll('allowed_payment_method_types[0]')).toEqual(['card']);
  expect(f.has('allowed_payment_method_types[1]')).toBe(false);
  expect(f.get('line_items[0][price_data][unit_amount]')).toBe('499');
  expect(f.get('line_items[0][price_data][currency]')).toBe('eur');
  expect(f.get('success_url')).toBe('https://remeed.fr/design?paid=1');
  expect(f.toString()).not.toContain('email');
});

it('takes real money only during the sale, test cards only from testers before it', () => {
  expect(canOrder('sk_live_x', true, false)).toBe(true);
  expect(canOrder('sk_live_x', false, true)).toBe(false);
  expect(canOrder('sk_test_x', false, true)).toBe(true);
  expect(canOrder('sk_test_x', false, false)).toBe(false);
  for (const tester of [true, false]) expect(canOrder('sk_test_x', true, tester)).toBe(false);
  for (const key of ['', 'pk_live_x', 'x_sk_live_']) expect(canOrder(key, true, true)).toBe(false);
});

it('sends people back to our own addresses only', () => {
  expect(originOf('https://dev.remeed.fr')).toBe('https://dev.remeed.fr');
  for (const o of [null, 'https://evil.example', 'https://remeed.fr.evil.example']) expect(originOf(o)).toBe('https://remeed.fr');
});
