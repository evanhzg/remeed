import { describe, expect, it } from 'vitest';
import { actionSecret, b64url, endpointTag, readAction, redeem, signAction, TOKEN_MAX_MS, TOKEN_TTL_MS, unb64url } from './actionToken';

const SECRET = 'test-secret-0123456789-abcdefghijklmnop';
const NOW = Date.UTC(2026, 11, 18, 20, 0);
const ENDPOINT = 'https://push.example.test/send/device-a';
const OTHER_DEVICE = 'https://push.example.test/send/device-b';

async function claims(over: Partial<Parameters<typeof signAction>[1]> = {}) {
  return { u: 'user-a', r: 'rem-1', d: '2026-12-18', o: '2026-12-18 21:00', t: NOW, s: await endpointTag(ENDPOINT), k: 'rem-1:2026-12-18', ...over };
}

/** A small push_subscriptions and push_log. */
function server(subs: Record<string, string> = { [ENDPOINT]: 'user-a', [OTHER_DEVICE]: 'user-b' }) {
  const spent = new Set<string>();
  return {
    spent,
    ownerOf: async (e: string) => subs[e] ?? null,
    spend: async (u: string, k: string) => {
      const key = `${u}|${k}`;
      if (spent.has(key)) return false;
      spent.add(key);
      return true;
    },
  };
}

describe('a token', () => {
  it('reads back what was signed, and lives 6 hours', async () => {
    const token = await signAction(SECRET, await claims(), NOW);
    const read = await readAction(SECRET, token, NOW + 1000);
    expect(read).toEqual({ ok: true, claims: { v: 1, ...(await claims()), exp: NOW + TOKEN_TTL_MS } });
  });

  it('holds ids and a time, no title or value', async () => {
    const token = await signAction(SECRET, await claims(), NOW);
    const body = JSON.parse(new TextDecoder().decode(unb64url(token.split('.')[0])!));
    expect(Object.keys(body).sort()).toEqual(['d', 'exp', 'k', 'o', 'r', 's', 't', 'u', 'v']);
    expect(token.length).toBeLessThan(400);
  });

  it('never lives more than 12 hours, whatever is asked', async () => {
    const token = await signAction(SECRET, await claims(), NOW, 48 * 3_600_000);
    const read = await readAction(SECRET, token, NOW);
    expect(read.ok && read.claims.exp).toBe(NOW + TOKEN_MAX_MS);
  });
});

describe('forgery', () => {
  it('another secret is refused', async () => {
    const token = await signAction('another-secret-0123456789-abcdefghijkl', await claims(), NOW);
    expect(await readAction(SECRET, token, NOW)).toEqual({ ok: false, why: 'forged' });
  });

  it('a changed account, reminder or ring is refused', async () => {
    const token = await signAction(SECRET, await claims(), NOW);
    const [body, sig] = token.split('.');
    const raw = JSON.parse(new TextDecoder().decode(unb64url(body)!));
    for (const change of [{ u: 'user-b' }, { r: 'rem-2' }, { o: '2026-12-18 22:00' }, { exp: NOW + 11 * 3_600_000 }]) {
      const forged = `${b64url(new TextEncoder().encode(JSON.stringify({ ...raw, ...change })))}.${sig}`;
      expect(await readAction(SECRET, forged, NOW)).toEqual({ ok: false, why: 'forged' });
    }
  });

  it('a changed signature, or none, is refused', async () => {
    const token = await signAction(SECRET, await claims(), NOW);
    const [body, sig] = token.split('.');
    const flipped = sig.slice(0, -2) + (sig.at(-2) === 'A' ? 'B' : 'A') + sig.at(-1);
    expect(await readAction(SECRET, `${body}.${flipped}`, NOW)).toEqual({ ok: false, why: 'forged' });
    expect(await readAction(SECRET, `${body}.`, NOW)).toEqual({ ok: false, why: 'malformed' });
    expect(await readAction(SECRET, body, NOW)).toEqual({ ok: false, why: 'malformed' });
    expect(await readAction(SECRET, `${body}.${sig}.x`, NOW)).toEqual({ ok: false, why: 'malformed' });
  });

  it('nonsense is refused without throwing', async () => {
    for (const t of [undefined, null, 42, {}, '', '..', 'a.b', 'é.é', 'x'.repeat(5000)]) expect((await readAction(SECRET, t, NOW)).ok).toBe(false);
  });

  it('a well signed body that isn’t a token is refused', async () => {
    const body = b64url(new TextEncoder().encode(JSON.stringify({ v: 1, u: 'user-a' })));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))));
    expect(await readAction(SECRET, `${body}.${sig}`, NOW)).toEqual({ ok: false, why: 'malformed' });
  });
});

describe('expiry', () => {
  it('works until it expires, not a moment after', async () => {
    const token = await signAction(SECRET, await claims(), NOW);
    expect((await readAction(SECRET, token, NOW + TOKEN_TTL_MS - 1)).ok).toBe(true);
    expect(await readAction(SECRET, token, NOW + TOKEN_TTL_MS)).toEqual({ ok: false, why: 'expired' });
  });

  it('one dated too far ahead (a server clock gone wrong) is refused too', async () => {
    const token = await signAction(SECRET, await claims(), NOW + 24 * 3_600_000);
    expect(await readAction(SECRET, token, NOW)).toEqual({ ok: false, why: 'expired' });
  });
});

describe('redeem: device, account and replay', () => {
  it('works once', async () => {
    const s = server();
    const token = await signAction(SECRET, await claims(), NOW);
    expect((await redeem({ secret: SECRET, token, endpoint: ENDPOINT, now: NOW, ...s })).ok).toBe(true);
    expect(await redeem({ secret: SECRET, token, endpoint: ENDPOINT, now: NOW, ...s })).toEqual({ ok: false, why: 'replay' });
  });

  it('one ring is answered once, whichever device answers it', async () => {
    const s = server({ [ENDPOINT]: 'user-a', [OTHER_DEVICE]: 'user-a' });
    const a = await signAction(SECRET, await claims(), NOW);
    const b = await signAction(SECRET, await claims({ s: await endpointTag(OTHER_DEVICE) }), NOW);
    expect((await redeem({ secret: SECRET, token: a, endpoint: ENDPOINT, now: NOW, ...s })).ok).toBe(true);
    expect(await redeem({ secret: SECRET, token: b, endpoint: OTHER_DEVICE, now: NOW, ...s })).toEqual({ ok: false, why: 'replay' });
  });

  it('only from the device it was sent to', async () => {
    const s = server();
    const token = await signAction(SECRET, await claims(), NOW);
    expect(await redeem({ secret: SECRET, token, endpoint: OTHER_DEVICE, now: NOW, ...s })).toEqual({ ok: false, why: 'device' });
    expect(await redeem({ secret: SECRET, token, endpoint: undefined, now: NOW, ...s })).toEqual({ ok: false, why: 'device' });
    expect(s.spent.size).toBe(0);
  });

  it('wrong account: a device that now belongs to someone else, or to no one', async () => {
    const token = await signAction(SECRET, await claims(), NOW);
    // The phone was signed in to another account since.
    expect(await redeem({ secret: SECRET, token, endpoint: ENDPOINT, now: NOW, ...server({ [ENDPOINT]: 'user-b' }) })).toEqual({ ok: false, why: 'device' });
    // Signed out, or "sign out everywhere": the subscription is gone.
    expect(await redeem({ secret: SECRET, token, endpoint: ENDPOINT, now: NOW, ...server({}) })).toEqual({ ok: false, why: 'device' });
  });

  it('wrong account: a token for one account never spends another’s', async () => {
    const s = server();
    const forB = await signAction(SECRET, await claims({ u: 'user-b' }), NOW);
    expect(await redeem({ secret: SECRET, token: forB, endpoint: ENDPOINT, now: NOW, ...s })).toEqual({ ok: false, why: 'device' });
  });

  it('a forged or expired token spends nothing', async () => {
    const s = server();
    const forged = await signAction('another-secret-0123456789-abcdefghijkl', await claims(), NOW);
    expect((await redeem({ secret: SECRET, token: forged, endpoint: ENDPOINT, now: NOW, ...s })).ok).toBe(false);
    const old = await signAction(SECRET, await claims(), NOW - TOKEN_TTL_MS);
    expect(await redeem({ secret: SECRET, token: old, endpoint: ENDPOINT, now: NOW, ...s })).toEqual({ ok: false, why: 'expired' });
    expect(s.spent.size).toBe(0);
  });
});

describe('the secret', () => {
  it('its own when set, else derived from the service key, never the key itself', async () => {
    const own = 'x'.repeat(40);
    expect(await actionSecret({ PUSH_ACTION_SECRET: own, SUPABASE_SERVICE_ROLE_KEY: 'k'.repeat(40) })).toBe(own);
    const derived = await actionSecret({ SUPABASE_SERVICE_ROLE_KEY: 'k'.repeat(40) });
    expect(derived).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(derived).not.toContain('kkkk');
    expect(await actionSecret({ SUPABASE_SERVICE_ROLE_KEY: 'k'.repeat(40) })).toBe(derived);
    expect(await actionSecret({ SUPABASE_SERVICE_ROLE_KEY: 'j'.repeat(40) })).not.toBe(derived);
  });
  it('none when nothing long enough is set', async () => {
    expect(await actionSecret({ PUSH_ACTION_SECRET: 'short' })).toBeNull();
    expect(await actionSecret({})).toBeNull();
  });
});
