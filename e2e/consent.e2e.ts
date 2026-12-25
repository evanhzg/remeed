import { expect, type Page, test } from '@playwright/test';
import { AGREED, UNANSWERED } from './agreed';

// Health data stays on the device until the person agrees. Signed in, against a pretend Supabase that
// keeps every request: nothing of theirs may be in any of them before a yes.

const ME = '00000000-0000-4000-8000-00000000000a';
const OWNER = '00000000-0000-4000-8000-00000000000b';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id: ME, aud: 'authenticated', role: 'authenticated', email: 'moi@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};
const item = (id: string, name: string) => ({ id, name, icon: 'cube', unit: 'u', qty: 3, minQty: 1, leadDays: 7, createdAt: 1, type: 'other' });
const row = (id: string, name: string) => ({ store: 'item', id, data: item(id, name), deleted: false, updated_at: '2026-12-01T00:00:00Z', synced_at: '2026-12-01T00:00:00Z' });

/** Signed in, with an item of one's own. `synced`: this device had synced before the question existed. */
async function device(page: Page, { synced = false, mine = true } = {}) {
  await page.addInitScript(
    ([key, s, sync, own]) => {
      let subscription: object | null = null;
      const manager = {
        getSubscription: async () => subscription,
        subscribe: async () => (subscription = { endpoint: 'https://push.test/1', options: {}, unsubscribe: async () => !(subscription = null), toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }) }),
      };
      Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager: manager }), addEventListener: () => undefined, removeEventListener: () => undefined, register: async () => ({}), getRegistration: async () => ({ pushManager: manager }) } });
      const notification = { permission: 'default', requestPermission: async () => (notification.permission = 'granted') };
      Object.defineProperty(window, 'Notification', { value: notification, configurable: true });
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key as string, s as string);
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2, setupDone: true }, version: 0 }));
      if (own) localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [own], moves: [] }, version: 2 }));
      if (sync) localStorage.setItem('remeed-sync', sync as string);
    },
    [SESSION_KEY, JSON.stringify(session), synced ? JSON.stringify({ userId: ME, cursor: '2026-12-01T00:00:00Z', known: { 'item/mine': 'x' }, v: 17 }) : null, mine ? item('mine', 'Stylos à moi') : null] as const,
  );
}

type Consent = { given: boolean | null; version: number | null; at: string | null; withdrawn_at: string | null; stored: boolean };
type Seen = { method: string; path: string; body: string };

/** Supabase, as far as the app can tell: keeps the answer, the records, and everything it was asked. */
async function server(page: Page, start: Consent, { rows = [] as ReturnType<typeof row>[], helps = false } = {}) {
  const s = { consent: { ...start }, rows, seen: [] as Seen[], broken: false };
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    s.seen.push({ method: req.method(), path: url.pathname + url.search, body: req.postData() ?? '' });
    const json = (body: unknown, status = 200, more = {}) => route.fulfill({ status, headers: { ...cors, ...more }, contentType: 'application/json', body: JSON.stringify(body) });
    const now = new Date().toISOString();
    if (url.pathname === '/auth/v1/token') return json(session);
    if (url.pathname === '/rest/v1/rpc/consent_state') return json(s.consent);
    if (url.pathname === '/rest/v1/rpc/consent_give') {
      s.consent = { ...s.consent, given: true, version: 1, at: now };
      return json(s.consent);
    }
    if (url.pathname === '/rest/v1/rpc/consent_withdraw') {
      s.rows = [];
      s.consent = { given: false, version: 1, at: now, withdrawn_at: now, stored: false };
      return json(s.consent);
    }
    if (url.pathname === '/rest/v1/rpc/export_stored') return json({ messages: [{ id: 'm1', photo: true, body: 'coucou' }] });
    if (url.pathname === '/rest/v1/rpc/export_photo') return json({ message: 'm1', data: '/9j/photo' });
    if (url.pathname === '/rest/v1/rpc/stock_push') return json((req.postDataJSON() as { p_rows: { id: string }[] }).p_rows.map((r) => r.id));
    if (url.pathname === '/rest/v1/records' && req.method() === 'GET') {
      if (s.broken) return json({ message: 'down' }, 500);
      const out = url.search.includes('store=eq.cgm') || url.search.includes(OWNER) ? [] : s.rows;
      return json(out, 200, { 'content-range': `${out.length ? `0-${out.length - 1}` : '*'}/${out.length}` });
    }
    if (url.pathname === '/functions/v1/circle') return json({ owner_id: OWNER, owner_name: 'Ana', role: 'viewer', scopes: ['reminders'], expires_at: '2099-01-01T00:00:00Z' });
    if (url.pathname === '/rest/v1/shares' && req.method() === 'GET') {
      return json(helps && !url.search.includes(`owner_id=eq.${ME}`) ? [{ owner_id: OWNER, member_id: ME, role: 'viewer', scopes: ['reminders'], notify: [], created_at: now }] : []);
    }
    if (url.pathname === '/rest/v1/profiles') return json([{ user_id: OWNER, name: 'Ana' }]);
    return json([], req.method() === 'GET' ? 200 : 201);
  });
  return s;
}

/** Everything that left the device and isn't a question: what is written, and the words of the person anywhere. */
/** Where what one notes is sent: the records, and the stock items (public.stock_push). */
const DATA = /^\/rest\/v1\/(records|rpc\/stock_push)/;
const written = (seen: Seen[]) => seen.filter((r) => r.method !== 'GET' && !/^\/rest\/v1\/rpc\/(consent_state|design_state|connect_state|tutors_state)/.test(r.path)).map((r) => `${r.method} ${r.path.split('?')[0]}`);
const said = (seen: Seen[]) => seen.map((r) => decodeURIComponent(r.path) + r.body).join('\n');
const local = (page: Page) => page.evaluate(() => JSON.stringify(localStorage));
/** Coming back to the front syncs, or would. */
const back = async (page: Page) => {
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(600);
};

test('before an answer, nothing of the person leaves; the question comes by itself, with nothing ticked', async ({ page }) => {
  await device(page);
  const s = await server(page, UNANSWERED);
  await page.goto('stock');
  const box = page.getByRole('checkbox', { name: /J'accepte que mes données de santé/ });
  await expect(box).toBeVisible();
  await expect(box).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('consent-terms')).toContainText('Francfort');
  await expect(page.getByTestId('consent-terms')).toContainText('HDS');
  await button(page, 'Fermer').tap();
  // Put away without an answer: not again before the next opening, and the app goes on.
  await expect(page.getByText('Stylos à moi').first()).toBeVisible();
  for (const path of ['Plan', 'Stock', 'Aujourd’hui']) {
    const tab = page.getByRole('link', { name: path }).or(page.getByRole('tab', { name: path })).first();
    if (await tab.count()) await tab.tap();
    await back(page);
  }
  await expect(box).toHaveCount(0);
  await page.goto('settings/account');
  await expect(box).toBeVisible();
  await back(page);

  expect(s.seen.some((r) => r.path === '/rest/v1/rpc/consent_state')).toBe(true);
  expect(written(s.seen)).toEqual([]);
  expect(s.seen.filter((r) => DATA.test(r.path))).toEqual([]);
  expect(said(s.seen)).not.toContain('Stylos');
});

// D-19: a guest's notes stay on the phone; signing in never sends them without a yes.
async function guestNotes(page: Page) {
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-diabetes')) return;
    // Opened without an account first, as a guest's phone was.
    localStorage.setItem('remeed-guest-notes', '{}');
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: [{ id: 'g1', kind: 'glucose', value: 112, at: '2026-12-20T08:00:00.000Z', note: 'invité glycémie' }] }, version: 0 }));
    localStorage.setItem('remeed-meals', JSON.stringify({ state: { foods: [{ id: 'f1', name: 'Pain invité', carbs: 25 }], meals: [] }, version: 0 }));
  });
}
const sentData = (s: { seen: Seen[] }) => said(s.seen.filter((r) => r.method === 'POST' && DATA.test(r.path)));

test('notes made without an account are not sent to an existing account until asked, and can stay on the phone', async ({ page }) => {
  await device(page);
  await guestNotes(page);
  const s = await server(page, AGREED, { rows: [row('theirs', 'Capteurs du compte')] });
  await page.goto('stock');
  const ask = page.getByTestId('guest-notes');
  await expect(ask).toContainText('moi@test.invalid');
  // The rest of the device syncs meanwhile; the notes don't, even after another opening.
  await expect.poll(() => sentData(s)).toContain('Stylos à moi');
  await page.reload();
  await expect(ask).toBeVisible();
  await back(page);
  expect(said(s.seen)).not.toContain('invité');

  await ask.getByRole('button', { name: 'Les laisser sur ce téléphone' }).tap();
  await expect(ask).toHaveCount(0);
  await back(page);
  await page.reload();
  await back(page);
  await expect(ask).toHaveCount(0);
  expect(said(s.seen)).not.toContain('invité');
  expect(await local(page)).toContain('invité glycémie');
});

test('the glucose and meals noted without an account are carried into it on saying so', async ({ page }) => {
  await device(page);
  await guestNotes(page);
  const s = await server(page, UNANSWERED);
  await page.goto('stock');
  await page.getByRole('checkbox').tap();
  await button(page, 'Accepter et synchroniser').tap();
  await page.getByTestId('guest-notes').getByRole('button', { name: 'Les ajouter à ce compte' }).tap();
  await expect.poll(() => sentData(s)).toContain('invité glycémie');
  expect(sentData(s)).toContain('Pain invité');
});

test('refusing online storage sends none of the guest notes, and keeps them', async ({ page }) => {
  await device(page);
  await guestNotes(page);
  const s = await server(page, UNANSWERED);
  await page.goto('stock');
  await button(page, 'Garder sur cet appareil').tap();
  await expect(page.getByTestId('consent-terms')).toHaveCount(0);
  await back(page);
  await expect(page.getByTestId('guest-notes')).toHaveCount(0);
  expect(said(s.seen)).not.toContain('invité');
  expect(await local(page)).toContain('invité glycémie');
  expect(await local(page)).toContain('Pain invité');
});

test('someone signed in before this existed is not asked about their own log', async ({ page }) => {
  await device(page);
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-diabetes')) return;
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: [{ id: 'g1', kind: 'glucose', value: 112, at: '2026-12-20T08:00:00.000Z', note: 'mon journal' }] }, version: 0 }));
  });
  const s = await server(page, UNANSWERED);
  await page.goto('stock');
  await page.getByRole('checkbox').tap();
  await button(page, 'Accepter et synchroniser').tap();
  await expect.poll(() => sentData(s)).toContain('mon journal');
  await expect(page.getByTestId('guest-notes')).toHaveCount(0);
});

/** Signed in and synced, then "sign out without erasing", then a value noted as a guest. */
async function signedOutWithANote(page: Page) {
  // Several openings of the app in one test.
  test.slow();
  await page.goto('settings/account');
  await button(page, 'Se déconnecter').tap();
  await button(page, 'Se déconnecter sans effacer').tap();
  await expect(page.getByRole('textbox', { name: 'E-mail', exact: true })).toBeVisible();
  await page.goto('log?focus=glucose');
  await page.getByRole('textbox', { name: /^Glycémie/ }).fill('137');
  await button(page, 'Enregistrer').tap();
  await expect.poll(() => local(page)).toContain('137');
  await page.goto('settings/account');
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill('moi@test.invalid');
  await page.getByRole('textbox', { name: /Mot de passe/ }).fill('0123456789ab');
  await button(page, 'Se connecter').tap();
}

test('a value noted after signing out is asked about, even by the same account', async ({ page }) => {
  await device(page);
  const s = await server(page, AGREED);
  await page.goto('stock');
  await expect.poll(() => sentData(s)).toContain('Stylos à moi');
  await signedOutWithANote(page);
  const ask = page.getByTestId('guest-notes');
  await expect(ask).toBeVisible();
  await back(page);
  expect(sentData(s)).not.toContain('137');
  await ask.getByRole('button', { name: 'Les laisser sur ce téléphone' }).tap();
  await back(page);
  expect(sentData(s)).not.toContain('137');
});

test('a value noted after signing out never goes to another account by itself', async ({ page }) => {
  await device(page);
  const other = '00000000-0000-4000-8000-00000000000c';
  const s = await server(page, AGREED);
  await page.goto('stock');
  await expect.poll(() => sentData(s)).toContain('Stylos à moi');
  await page.route(/\/auth\/v1\/token/, (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      contentType: 'application/json',
      body: JSON.stringify({ ...session, access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: other, role: 'authenticated', exp })}.x`, user: { ...session.user, id: other, email: 'autre@test.invalid' } }),
    }),
  );
  await signedOutWithANote(page);
  await expect(page.getByTestId('other-account')).toBeVisible();
  await back(page);
  expect(sentData(s)).not.toContain('137');
});

// F-11: an expired token and no network is not signed out.
test('a value logged offline with an expired token is the account’s own: sent on reconnecting, without a question', async ({ page }) => {
  await page.clock.install();
  await device(page);
  const s = await server(page, AGREED);
  await page.goto('stock');
  await expect.poll(() => sentData(s)).toContain('Stylos à moi');

  const offline = /supabase\.co\/auth\//;
  await page.route(offline, (route) => route.abort());
  await page.evaluate((key) => {
    const kept = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...kept, expires_at: Math.floor(Date.now() / 1000) - 60 }));
  }, SESSION_KEY);
  await page.goto('log?focus=glucose');
  // Supabase retries for half a minute before it says it cannot renew: that half minute is played.
  for (let i = 0; i < 40; i++) {
    await page.clock.runFor(1000);
    await page.waitForTimeout(50);
  }
  await expect(page.getByTestId('local-only')).toHaveCount(0);
  await page.getByRole('textbox', { name: /^Glycémie/ }).fill('137');
  await button(page, 'Enregistrer').tap();
  await expect.poll(() => local(page)).toContain('137');

  await page.unroute(offline);
  await page.goto('stock');
  await expect.poll(() => sentData(s), { timeout: 30_000 }).toContain('137');
  await expect(page.getByTestId('guest-notes')).toHaveCount(0);
});

// R094: signing up in the middle of the tour asks the storage question over it, without losing the link.
test('a link opened on a first visit is still where the tour ends after signing in during it', async ({ page }) => {
  await server(page, UNANSWERED);
  await page.goto('plan?tab=lists');
  await expect(page).toHaveURL(/\/welcome$/);
  await page.goto('welcome?at=account');
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill('moi@test.invalid');
  await page.getByRole('textbox', { name: /Mot de passe/ }).fill('0123456789ab');
  await button(page, 'Se connecter').tap();
  await expect(page.getByTestId('consent-terms')).toBeVisible();
  await button(page, 'Garder sur cet appareil').tap();
  await expect(page.getByTestId('consent-terms')).toHaveCount(0);
  await button(page, 'Passer').tap();
  await expect(page).toHaveURL(/\/plan\?tab=lists$/);
});

test('agreeing needs the box, then everything is sent', async ({ page }) => {
  await device(page);
  const s = await server(page, UNANSWERED);
  await page.goto('stock');
  await button(page, 'Accepter et synchroniser').tap();
  await expect(page.getByRole('alert')).toContainText('cochez d’abord la case');
  expect(written(s.seen)).toEqual([]);
  await page.getByRole('checkbox').tap();
  await button(page, 'Accepter et synchroniser').tap();
  await expect(page.getByTestId('consent-terms')).toHaveCount(0);
  await expect.poll(() => said(s.seen.filter((r) => r.method === 'POST' && DATA.test(r.path)))).toContain('Stylos à moi');
  const order = written(s.seen);
  expect(order.indexOf('POST /rest/v1/rpc/consent_give')).toBeLessThan(order.findIndex((w) => /(records|stock_push)$/.test(w)));
  expect(s.seen.find((r) => r.path.startsWith('/rest/v1/rpc/consent_give'))?.body).toBe('{"p_version":1}');

  // Agreed: never asked again, not even for an instant.
  await page.addInitScript(() => {
    new MutationObserver(() => document.querySelector('[data-testid=consent-terms]') && localStorage.setItem('flashed', '1')).observe(document, { childList: true, subtree: true });
  });
  await page.goto('stock');
  await back(page);
  await expect(page.getByText('Stylos à moi').first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('flashed'))).toBeNull();
});

test('keeping it on the device: nobody insists, and what needs it says so quietly', async ({ page }) => {
  await device(page);
  const s = await server(page, UNANSWERED);
  await page.goto('stock');
  await button(page, 'Garder sur cet appareil').tap();
  await expect(page.getByTestId('consent-terms')).toHaveCount(0);
  await expect(page.getByText('Stylos à moi').first()).toBeVisible();
  expect(written(s.seen)).toEqual(['POST /rest/v1/rpc/consent_withdraw']);

  for (const [path, text] of [
    ['settings/sensor', "Les lectures d'un capteur passent par votre compte"],
    ['settings/widget', 'Le widget lit vos données en ligne'],
    ['settings/circle', 'Pour partager avec vos proches'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByTestId('consent-first').first()).toContainText(text);
    await back(page);
    await expect(page.getByTestId('consent-terms')).toHaveCount(0);
  }
  await page.goto('settings/account');
  await expect(page.getByTestId('storage-card')).toContainText("Rien n'est enregistré en ligne");
  await button(page, 'Se déconnecter').tap();
  await expect(page.getByTestId('sign-out')).toContainText('ne sont que sur cet appareil');
  expect(written(s.seen)).toEqual(['POST /rest/v1/rpc/consent_withdraw']);
  expect(said(s.seen)).not.toContain('Stylos');
  expect(await local(page)).toContain('Stylos à moi');
});

test('no longer storing online: all of it is copied here first, then erased, and stays here', async ({ page }) => {
  await device(page, { synced: true });
  const s = await server(page, AGREED, { rows: [row('mine', 'Stylos à moi')] });
  await page.goto('settings/account');
  await expect(page.getByText(/Dernière synchro/)).toBeVisible();
  // Added from another device, and not here yet.
  s.rows.push(row('far', "Capteurs de l'ordinateur"));
  await button(page, 'Ne plus stocker en ligne').tap();
  const panel = page.getByTestId('stop-storing');
  await expect(panel).toContainText('Ne sont pas copiés');

  // The copy of what won't be here: complete, photo included.
  await button(page, 'Préparer le fichier').tap();
  await expect(button(page, 'Enregistrer le fichier')).toBeVisible();
  expect(s.seen.map((r) => r.path.split('?')[0])).toEqual(expect.arrayContaining(['/rest/v1/rpc/export_stored', '/rest/v1/rpc/export_photo', '/rest/v1/share_views']));

  // It can't be read: nothing is erased.
  s.broken = true;
  await button(page, 'Copier ici, puis effacer en ligne').tap();
  await expect(panel.getByRole('alert')).toContainText("rien n'a été effacé en ligne");
  expect(written(s.seen)).not.toContain('POST /rest/v1/rpc/consent_withdraw');

  s.broken = false;
  s.seen.length = 0;
  await button(page, 'Copier ici, puis effacer en ligne').tap();
  await expect(page.getByTestId('storage-card')).toContainText("Rien n'est enregistré en ligne");
  const paths = s.seen.map((r) => r.path.split('?')[0]);
  expect(paths.indexOf('/rest/v1/records')).toBeGreaterThanOrEqual(0);
  expect(paths.lastIndexOf('/rest/v1/records')).toBeLessThan(paths.indexOf('/rest/v1/rpc/consent_withdraw'));
  await back(page);
  await page.goto('stock');
  await expect(page.getByText('Stylos à moi').first()).toBeVisible();
  await expect(page.getByText("Capteurs de l'ordinateur").first()).toBeVisible();
  await back(page);
  expect(written(s.seen).filter((w) => /(records|stock_push)$/.test(w))).toEqual([]);
});

test('withdrawn on another device: this one keeps its copy and sends nothing, until a new yes sends all of it', async ({ page }) => {
  await device(page, { synced: true });
  const s = await server(page, { given: false, version: 1, at: '2026-12-20T08:00:00Z', withdrawn_at: '2026-12-20T08:00:00Z', stored: false });
  await page.goto('stock');
  await back(page);
  await expect(page.getByText('Stylos à moi').first()).toBeVisible();
  await expect(page.getByTestId('consent-terms')).toHaveCount(0);
  expect(written(s.seen)).toEqual([]);
  expect(s.seen.filter((r) => DATA.test(r.path))).toEqual([]);

  await page.goto('consent');
  await page.getByRole('checkbox').tap();
  await button(page, 'Accepter et synchroniser').tap();
  // This device believed it was online already: it isn't any more.
  await expect.poll(() => said(s.seen.filter((r) => r.method === 'POST' && DATA.test(r.path)))).toContain('Stylos à moi');
  await page.goto('stock');
  await expect(page.getByText('Stylos à moi').first()).toBeVisible();
});

test('someone who only helps joins, gets notifications, and stores nothing of their own', async ({ page, browserName }) => {
  await device(page, { mine: false });
  const s = await server(page, UNANSWERED, { helps: true });
  await page.goto(`join?code=${'Ab3_-'.repeat(6)}xy`);
  await button(page, 'Rejoindre').tap();
  await expect(page.getByTestId('join-done')).toBeVisible();
  // On an iPhone browser, the app has to be installed first (WebKit here).
  if (browserName !== 'webkit') {
    await button(page, 'Activer les notifications').tap();
    await expect(page.getByTestId('join-notify')).toContainText('Activées sur cet appareil.');
    expect(written(s.seen)).toContain('POST /rest/v1/push_subscriptions');
  }
  await page.goto('./');
  await expect(page.getByTestId('circle-today')).toBeVisible();
  await back(page);
  // Not asked about data they don't have.
  await expect(page.getByTestId('consent-terms')).toHaveCount(0);
  expect(written(s.seen).filter((w) => !/\/(functions\/v1\/circle|push_subscriptions|shares)$/.test(w))).toEqual([]);
  expect(s.seen.filter((r) => r.method !== 'GET' && DATA.test(r.path))).toEqual([]);
});

test('the tour does not hold back a helper who never answered', async ({ page }) => {
  await device(page, { mine: false });
  await page.addInitScript(() => {
    if (localStorage.getItem('tour-again')) return;
    localStorage.setItem('tour-again', '1');
    localStorage.removeItem('remeed-nav-prefs');
  });
  await server(page, UNANSWERED, { helps: true });
  await page.goto('welcome');
  await expect(page.getByTestId('circle-today')).toBeVisible();
});

test('their own reminders say what they need, and open the question first', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'an iPhone browser cannot turn notifications on: nothing is offered there');
  await device(page);
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-reminders')) return;
    localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: [{ id: 'r1', title: 'Comprimé du soir', kind: 'custom', enabled: true, time: '20:00', everyDays: 1, createdAt: 1 }], dismissed: [] }, version: 0 }));
  });
  const s = await server(page, { given: false, version: 1, at: '2026-12-20T08:00:00Z', withdrawn_at: '2026-12-20T08:00:00Z', stored: false });
  await page.goto('reminder?id=r1');
  await expect(page.getByTestId('consent-first')).toContainText('Pour que vos rappels sonnent ici');
  await expect(button(page, 'Activer les notifications')).toHaveCount(0);
  await button(page, 'Voir et choisir').tap();
  await expect(page.getByTestId('consent-terms')).toBeVisible();
  expect(written(s.seen)).toEqual([]);
});
