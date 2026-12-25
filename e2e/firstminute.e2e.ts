import { expect, type Page, test } from '@playwright/test';
import { AGREED, CONSENT_STATE, UNANSWERED } from './agreed';

// The first minute after an invitation, signed in against a pretend Supabase (like chat.e2e.ts).

const OWNER = '00000000-0000-4000-8000-00000000000a';
const ME = '00000000-0000-4000-8000-00000000000b';
const CODE = 'Ab3_-'.repeat(6) + 'xy';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = (id: string) => ({
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id, aud: 'authenticated', role: 'authenticated', email: 'ami@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** A device that never opened remeed, signed in as `user`, with notifications off and a phone that accepts them. */
async function device(page: Page, user: string, seen = false) {
  await page.addInitScript(
    ([key, s, done]) => {
      let subscription: object | null = null;
      const manager = {
        getSubscription: async () => subscription,
        subscribe: async () => (subscription = { endpoint: 'https://push.test/1', options: {}, toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }) }),
      };
      Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager: manager }), addEventListener: () => undefined, removeEventListener: () => undefined, register: async () => ({}), getRegistration: async () => undefined } });
      const notification = { permission: 'default', requestPermission: async () => (notification.permission = 'granted') };
      Object.defineProperty(window, 'Notification', { value: notification, configurable: true });
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key, s);
      if (done) localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2, setupDone: true }, version: 0 }));
    },
    [SESSION_KEY, JSON.stringify(session(user)), seen] as const,
  );
}

type Options = { role?: 'viewer' | 'editor'; scopes?: string[]; owner?: boolean };

/** Ana shares; the account is in her circle once it has accepted. */
async function server(page: Page, { role = 'viewer', scopes = ['reminders', 'stock'], owner = false }: Options = {}) {
  const share = { owner_id: OWNER, member_id: ME, role, scopes, notify: [] as string[], created_at: new Date().toISOString() };
  const patches: unknown[] = [];
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/functions/v1/circle') {
      const { action } = req.postDataJSON() as { action: string };
      const info = { owner_id: OWNER, owner_name: 'Ana', role, scopes, expires_at: '2099-01-01T00:00:00Z' };
      return json(action === 'invite.create' ? {} : info);
    }
    if (url.pathname === '/rest/v1/shares') {
      if (req.method() === 'PATCH') {
        patches.push(req.postDataJSON());
        Object.assign(share, req.postDataJSON());
        return json([], 204);
      }
      // Asked as the member, or as the owner.
      return json(url.search.includes(`owner_id=eq.${ME}`) ? [] : [share]);
    }
    if (url.pathname === '/rest/v1/profiles') return json([{ user_id: OWNER, name: 'Ana' }, { user_id: ME, name: 'Léo' }]);
    // The owner agreed to online storage; the one who joins never answered, and needn't.
    if (url.pathname === CONSENT_STATE) return json(owner ? AGREED : UNANSWERED);
    if (req.method() === 'GET') return json([]);
    return json([], 201);
  });
  return patches;
}

test('a fresh account joins, sets notifications, and gets to the space with a hint put away for good', async ({ page, browserName }) => {
  await device(page, ME);
  const patches = await server(page, { role: 'editor' });
  await page.goto(`join?code=${CODE}`);
  await button(page, 'Rejoindre').tap();

  await expect(page.getByTestId('join-done')).toHaveText('Vous êtes dans le cercle de Ana.');
  await expect(page.getByTestId('join-can')).toHaveCount(2);
  await expect(page.getByTestId('join-can').first()).toContainText('vous pouvez en ajouter, les cocher');
  await expect(page.getByTestId('join-can').last()).toContainText('changer les quantités');
  const notify = page.getByTestId('join-notify');
  await expect(notify).toContainText('Ana peut aussi choisir de vous prévenir');
  await button(page, 'Rappels et rendez-vous').tap();
  await expect.poll(() => patches).toContainEqual({ notify: ['reminders'] });
  if (browserName === 'webkit') {
    // An iPhone browser: the app has to be installed first.
    await expect(page.getByTestId('join-install')).toContainText("Sur l’écran d’accueil");
    await expect(page.getByTestId('push-prompt')).toHaveCount(0);
  } else {
    await expect(page.getByTestId('push-prompt')).toHaveCount(1);
    await button(page, 'Activer les notifications').tap();
    await expect(notify).toContainText('Activées sur cet appareil.');
    await expect(page.getByTestId('push-prompt')).toHaveCount(0);
  }

  // No tour about their own health on the way.
  await button(page, "Ouvrir l’espace de Ana").tap();
  const hint = page.getByTestId('circle-hint');
  await expect(hint).toContainText('« Fait » coche un rappel.');
  await expect(hint).toContainText('− et + changent le stock.');
  await expect(page.getByText("Ana n’a pas encore de rappel.")).toBeVisible();
  await expect(page.getByText("Ana n’a pas encore d’article en stock.")).toBeVisible();
  await button(page, 'Compris').tap();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Ana n’a pas encore de rappel.")).toBeVisible();
  await expect(hint).toHaveCount(0);

  // Today: the way to the circle, and no question about their own health.
  await page.goto('./');
  await expect(page.getByTestId('circle-today')).toBeVisible();
  await expect(page.getByTestId('care-ask')).toHaveCount(0);
  await button(page, 'Mon cercle').tap();
  await expect(page.getByTestId('circle-person')).toContainText('Je vois chez Ana');
});

test('a viewer reads what they can do, and the hint offers nothing to change', async ({ page }) => {
  await device(page, ME);
  await server(page, { scopes: ['diabetes', 'reminders'] });
  await page.goto(`join?code=${CODE}`);
  await button(page, 'Rejoindre').tap();
  await expect(page.getByTestId('join-can').first()).toContainText('En lecture seule');
  await expect(page.getByTestId('join-can').last()).toContainText('et vous pouvez en discuter');
  await button(page, "Ouvrir l’espace de Ana").tap();
  const hint = page.getByTestId('circle-hint');
  await expect(hint).toContainText('La bulle');
  await expect(hint).not.toContainText('Fait');
});

test('a first start: someone invited signs in from the tour and is not asked about their health', async ({ page }) => {
  await device(page, ME);
  await server(page);
  await page.goto('welcome');
  // Signed in already, in a circle, nothing of their own: the tour ends on Today.
  await expect(page.getByTestId('circle-today')).toBeVisible();
});

test('the owner sees who joined, and the way to have them told', async ({ page }) => {
  await device(page, OWNER, true);
  await server(page, { owner: true });
  await page.goto('circle');
  const person = page.getByTestId('circle-person');
  await expect(person.getByTestId('person-new')).toBeVisible();
  await person.getByRole('button', { name: /^Réglages pour / }).tap();
  const joined = page.getByTestId('circle-joined');
  await expect(joined).toContainText('a rejoint votre cercle.');
  await joined.getByRole('button', { name: /^Prévenir .* si un rappel reste sans réponse$/ }).tap();
  await expect(page).toHaveURL(/plan\?tab=reminders/);
});
