import { expect, type Page, test } from '@playwright/test';
import { AGREED, CONSENT_STATE } from './agreed';

// Signed in, against a pretend Supabase: what leaves the device, and what stays on it.
// Not the shared fixture, which forbids any request to Supabase.

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = (id: string) => ({
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id, aud: 'authenticated', role: 'authenticated', email: 'b@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
});

/** The device: signed in as `user`, holding an item last synced with `owner`. */
async function device(page: Page, user: string, owner: string) {
  await page.addInitScript(
    ([key, s, o]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key, s);
      localStorage.setItem('remeed-theme', 'dark');
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2 }, version: 0 }));
      localStorage.setItem('remeed-sync', JSON.stringify({ userId: o, cursor: null, known: {}, v: 4 }));
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [{ id: 'secret', name: 'Stylos de A', icon: 'cube', unit: 'u', qty: 3, minQty: 1, leadDays: 7, createdAt: 1, type: 'other' }], moves: [] }, version: 2 }));
    },
    [SESSION_KEY, JSON.stringify(session(user)), owner] as const,
  );
}

/** Answers like Supabase and keeps what was sent. `down`: no network. */
async function server(page: Page, rows: object[] = [], opts: { down?: boolean } = {}) {
  const seen: { method: string; path: string; body: string }[] = [];
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (opts.down) return route.abort();
    seen.push({ method: req.method(), path: url.pathname + url.search, body: req.postData() ?? '' });
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === CONSENT_STATE) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(AGREED) });
    // Stock items: taken as sent (public.stock_push).
    if (url.pathname === '/rest/v1/rpc/stock_push') return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify((req.postDataJSON() as { p_rows: { id: string }[] }).p_rows.map((r) => r.id)) });
    const pull = req.method() === 'GET' && url.pathname === '/rest/v1/records' && !url.search.includes('store=eq.cgm');
    return route.fulfill({ status: req.method() === 'GET' ? 200 : 201, headers: cors, contentType: 'application/json', body: JSON.stringify(pull ? rows : []) });
  });
  return seen;
}

const row = { store: 'item', id: 'mine', data: { id: 'mine', name: 'Capteurs de B', icon: 'cube', unit: 'u', qty: 5, minQty: 1, leadDays: 7, createdAt: 1, type: 'other' }, deleted: false, updated_at: '2026-12-01T00:00:00Z', synced_at: '2026-12-01T00:00:00Z' };

test("a device that holds someone else's data never sends it to the account that signs in", async ({ page }) => {
  await device(page, B, A);
  const seen = await server(page, [row]);
  await page.goto('settings/account');
  await expect(page.getByTestId('other-account')).toContainText("Cet appareil contient les données d’un autre compte");
  // Going around and coming back to the front would normally sync.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(500);
  expect(seen.filter((r) => r.path.startsWith('/rest/v1/records'))).toEqual([]);

  page.once('dialog', (d) => void d.accept());
  await button(page, 'Utiliser les données de ce compte').tap();
  await page.waitForEvent('load');
  await page.goto('stock');
  await expect(page.getByText('Capteurs de B').first()).toBeVisible();
  await expect(page.getByText('Stylos de A')).toHaveCount(0);
  expect(seen.map((r) => r.body).join()).not.toContain('Stylos de A');
});

test('signing out can erase the device, and keeps its theme', async ({ page }) => {
  await device(page, A, A);
  const seen = await server(page);
  await page.goto('settings/account');
  await button(page, 'Se déconnecter').tap();
  const box = page.getByTestId('sign-out');
  await expect(box).toBeVisible();
  await expect(box).not.toContainText('modification');
  await button(page, 'Se déconnecter et effacer ici').tap();
  await page.waitForEvent('load');
  // This device only: the others stay signed in.
  expect(seen.find((r) => r.path.startsWith('/auth/v1/logout'))?.path).toContain('scope=local');
  const kept = await page.evaluate(() => JSON.stringify(localStorage));
  expect(kept).not.toContain('Stylos de A');
  expect(kept).not.toContain('access_token');
  expect(await page.evaluate(() => localStorage.getItem('remeed-theme'))).toBe('dark');
  await expect(page.getByRole('textbox', { name: 'E-mail' })).toBeVisible();
});

test('offline, signing out warns about what was not sent, and still works', async ({ page }) => {
  await device(page, A, A);
  await server(page, [], { down: true });
  await page.goto('settings/account');
  await button(page, 'Se déconnecter').tap();
  await expect(page.getByTestId('sign-out')).toContainText('pas encore dans votre compte');
  await button(page, 'Se déconnecter sans effacer').tap();
  await expect(page.getByRole('textbox', { name: 'E-mail' })).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), SESSION_KEY)).toBeNull();
  await page.goto('stock');
  await expect(page.getByText('Stylos de A').first()).toBeVisible();
});

test('erasing everything signs out too', async ({ page }) => {
  await device(page, A, A);
  await server(page);
  await page.goto('settings/data');
  await expect(page.getByTestId('privacy')).toContainText("pas chiffrée de bout en bout");
  page.once('dialog', (d) => void d.accept());
  await button(page, 'Effacer toutes les données').tap();
  await page.waitForEvent('load');
  expect(await page.evaluate((k) => localStorage.getItem(k), SESSION_KEY)).toBeNull();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Stylos de A');
});

test('the page runs only its own scripts and talks only to its server', async ({ page }) => {
  await page.goto('stock');
  const blocked = await page.evaluate(async () => {
    const out: string[] = [];
    document.addEventListener('securitypolicyviolation', (e) => out.push(e.effectiveDirective));
    const inline = document.createElement('script');
    inline.textContent = 'window.hacked = 1';
    document.head.append(inline);
    const far = document.createElement('script');
    far.src = 'https://example.com/x.js';
    document.head.append(far);
    await fetch('https://example.com/steal').catch(() => undefined);
    await new Promise((r) => setTimeout(r, 300));
    return { out: out.sort(), hacked: 'hacked' in window };
  });
  expect(blocked).toEqual({ out: ['connect-src', 'script-src-elem', 'script-src-elem'], hacked: false });
});

test('a reminder tells someone after the delay chosen, and the ring says who and when', async ({ page }) => {
  await device(page, B, B);
  await server(page);
  const json = (body: object[]) => ({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json', body: JSON.stringify(body) });
  // Ana is in the circle with the reminders shared.
  await page.route(/\/rest\/v1\/shares\?/, (r) => (r.request().method() === 'GET' ? r.fulfill(json([{ owner_id: B, member_id: A, role: 'viewer', scopes: ['reminders'], notify: [], created_at: '2026-12-01T00:00:00Z' }])) : r.fallback()));
  await page.route(/\/rest\/v1\/profiles\?/, (r) => (r.request().method() === 'GET' ? r.fulfill(json([{ user_id: A, name: 'Ana' }])) : r.fallback()));
  // Yesterday at 9:10 in Paris (the browser's zone): never past the pretend session's end.
  const day = new Date(Date.now() - 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const utc = Date.parse(`${day}T09:10:00Z`);
  const paris = Number(new Date(utc).toLocaleString('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hour12: false }));
  await page.clock.setFixedTime(new Date(utc - (paris - 9) * 3_600_000));
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-reminders')) return;
    localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: [{ id: 'p', kind: 'custom', title: 'Comprimé', time: '09:00', everyDays: 1, enabled: true, insist: true }] }, version: 0 }));
  });
  await page.goto('reminder?id=p');
  await expect(page.getByTestId('alert-after')).toHaveCount(0);
  await button(page, 'Ana').tap();
  await expect(page.getByText(/^Après 1 h 30 sans réponse/)).toBeVisible();
  await page.getByTestId('alert-after').getByRole('button', { name: '30 min', exact: true }).tap();
  await expect(page.getByText(/^Après 30 min sans réponse/)).toBeVisible();
  await button(page, 'Enregistrer').tap();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-reminders') ?? '{}').state.reminders[0]);
  await expect.poll(saved).toMatchObject({ alertAfter: 30, alert: [A] });

  await page.goto('due?id=p');
  await expect(page.getByTestId('will-tell')).toHaveText('Sans réponse, alerte à Ana à 09:30, puis un message quand ce sera fait.');
});

/** A phone with the app installed and notifications as given, without a real push service. */
async function phonePush(page: Page, permission: 'default' | 'denied') {
  await page.addInitScript((start) => {
    let state = sessionStorage.getItem('perm') ?? start;
    let sub: object | null = null;
    const made = { endpoint: 'https://web.push.apple.com/x', options: {}, toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => true };
    if (state === 'granted') sub = made;
    const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = made) }, addEventListener: () => undefined, update: async () => undefined };
    const sw = { ready: Promise.resolve(reg), register: async () => reg, getRegistration: async () => reg, addEventListener: () => undefined, removeEventListener: () => undefined, controller: null };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, get: () => sw });
    Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true });
    class N {
      static get permission() {
        return state;
      }
      static requestPermission = async () => {
        state = 'granted';
        sessionStorage.setItem('perm', state);
        return state;
      };
    }
    Object.defineProperty(window, 'Notification', { configurable: true, value: N });
    if (!('PushManager' in window)) Object.defineProperty(window, 'PushManager', { configurable: true, value: class {} });
    if (!localStorage.getItem('remeed-reminders')) localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: [{ id: 'p', kind: 'custom', title: 'Comprimé', time: '09:00', everyDays: 1, enabled: true }] }, version: 0 }));
  }, permission);
}

test('notifications off on a device with reminders: Today offers to turn them on, once until asked again', async ({ page }) => {
  await device(page, B, B);
  const seen = await server(page);
  await phonePush(page, 'default');
  await page.goto('');
  const prompt = page.getByTestId('push-prompt');
  await expect(prompt).toContainText('Les notifications sont coupées sur cet appareil');
  await button(page, 'Pas maintenant').tap();
  await expect(prompt).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Comprimé').first()).toBeVisible();
  await expect(prompt).toHaveCount(0);

  // Where it matters it is still said, and one tap is enough.
  await page.goto('sick');
  await expect(prompt).toHaveCount(0);
  await button(page, 'Je suis malade : commencer').tap();
  await expect(prompt).toContainText('ne sonneront pas');
  await button(page, 'Activer les notifications').tap();
  await expect(prompt).toHaveCount(0);
  expect(seen.some((r) => r.method === 'POST' && r.path.startsWith('/rest/v1/push_subscriptions'))).toBe(true);
});

test('notifications refused: it says where to allow them, without a button that would do nothing', async ({ page }) => {
  await device(page, B, B);
  await server(page);
  await phonePush(page, 'denied');
  await page.goto('');
  await expect(page.getByTestId('push-prompt')).toContainText('Réglages de l’iPhone');
  await expect(button(page, 'Activer les notifications')).toHaveCount(0);
});

// F-13: no network and an access token past its hour is out of reach, not signed out.
const AWAY = "Hors d’atteinte : la synchro reprendra au retour du réseau.";

/** Signed in as A, the token past its hour and the auth server out of reach. `answer`: what the device remembers about online storage. */
async function awayDevice(page: Page, answer?: object) {
  await page.clock.install();
  await device(page, A, A);
  await server(page);
  await page.route(/supabase\.co\/auth\//, (route) => route.abort());
  await page.addInitScript(
    ([key, kept]) => {
      const session = JSON.parse(localStorage.getItem(key!) ?? 'null');
      if (session) localStorage.setItem(key!, JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 60 }));
      if (kept) localStorage.setItem('consent-answer', kept);
    },
    [SESSION_KEY, answer ? JSON.stringify({ userId: A, state: answer }) : null] as const,
  );
}

/** Supabase retries for half a minute before it says it cannot renew: that half minute is played. */
async function wait(page: Page, done: () => Promise<boolean>) {
  for (let i = 0; i < 80 && !(await done()); i++) {
    await page.clock.runFor(1000);
    await page.waitForTimeout(50);
  }
}

test('offline with an expired token, Réglages still says who is signed in and lets them sign out', async ({ page }) => {
  await awayDevice(page);

  await page.goto('settings');
  const account = page.getByRole('link', { name: /^Compte, / }).first();
  // At once, before Supabase has given up.
  await expect(account).toHaveAccessibleName('Compte, b@test.invalid');
  await wait(page, () => page.getByText(AWAY).isVisible());
  await expect(page.getByText(AWAY)).toBeVisible();

  await account.tap();
  await expect(page.getByText('Connecté : b@test.invalid')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'E-mail', exact: true })).toHaveCount(0);
  await button(page, 'Se déconnecter').tap();
  const asked = page.getByTestId('sign-out');
  await wait(page, () => asked.isVisible());
  // No remembered "yes": not to be promised that the account has it.
  await expect(asked).toContainText('Vos données ne sont que sur cet appareil');
  await button(page, 'Se déconnecter sans effacer').tap();
  const form = page.getByRole('textbox', { name: 'E-mail', exact: true });
  await wait(page, () => form.isVisible());
  await expect(form).toBeVisible();
  await expect(button(page, 'Se déconnecter')).toHaveCount(0);
});

test('offline with an expired token after refusing online storage, nothing is said to be waiting to sync', async ({ page }) => {
  await awayDevice(page, { ...AGREED, given: false, stored: false });
  await page.goto('settings');
  const account = page.getByRole('link', { name: /^Compte, / }).first();
  const local = 'Compte, b@test.invalid';
  await expect(account).toContainText('Connecté : vos données restent sur cet appareil');
  // Past the point where Supabase gives up.
  for (let i = 0; i < 40; i++) {
    await page.clock.runFor(1000);
    await page.waitForTimeout(50);
  }
  await expect(account).toHaveAccessibleName(local);
  await expect(account).toContainText('Connecté : vos données restent sur cet appareil');
  await expect(page.getByText(AWAY)).toHaveCount(0);
  await account.tap();
  await expect(page.getByText('Connecté : b@test.invalid')).toBeVisible();
  await expect(button(page, 'Se déconnecter')).toBeVisible();
  await expect(page.getByText(AWAY)).toHaveCount(0);
  await expect(page.getByText('Synchronisation…')).toHaveCount(0);
});

test('offline with an expired token, agreed but never synced, signing out warns that nothing was sent', async ({ page }) => {
  await awayDevice(page, AGREED);
  await page.addInitScript(() => localStorage.removeItem('remeed-sync'));
  await page.goto('settings/account');
  await button(page, 'Se déconnecter').tap();
  const asked = page.getByTestId('sign-out');
  await wait(page, () => asked.isVisible());
  await expect(asked).toContainText('pas encore dans votre compte');
});

test('signed out, Réglages shows the sign-in form', async ({ page }) => {
  await server(page);
  await page.addInitScript(() => localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2 }, version: 0 })));
  await page.goto('settings');
  await expect(page.getByRole('link', { name: /^Compte, Non connecté/ })).toBeVisible();
  await page.goto('settings/account');
  await expect(page.getByRole('textbox', { name: 'E-mail', exact: true })).toBeVisible();
  await expect(button(page, 'Se déconnecter')).toHaveCount(0);
});
