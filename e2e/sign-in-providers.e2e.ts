import { expect, type Page, test } from '@playwright/test';
import { AGREED, CONSENT_STATE } from './agreed';

// Google & co and passkeys, against a pretend Supabase that offers them (GET /auth/v1/settings).

const B = '00000000-0000-4000-8000-00000000000b';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = (id: string) => ({
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id, aud: 'authenticated', role: 'authenticated', email: 'b@test.invalid', app_metadata: { provider: 'google' }, user_metadata: {}, identities: [], created_at: '2026-01-01T00:00:00Z' },
});
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const json = (body: unknown, status = 200) => ({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });

type Opts = { settings?: object; signedIn?: boolean; keys?: object[] };

async function server(page: Page, o: Opts = {}) {
  const seen: { method: string; path: string; body: string }[] = [];
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    seen.push({ method: req.method(), path: url.pathname + url.search, body: req.postData() ?? '' });
    const p = url.pathname;
    if (p === '/auth/v1/settings') return route.fulfill(json(o.settings ?? {}));
    if (p === '/auth/v1/authorize') {
      // The provider's page, skipped: straight back to the app with a code.
      const back = new URL(url.searchParams.get('redirect_to') ?? '');
      back.searchParams.set('code', 'c0de');
      // A page that sends the browser on (WebKit can't be handed a redirect here).
      return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back.toString())})</script>` });
    }
    if (p === '/auth/v1/token') return route.fulfill(json(session(B)));
    if (p === '/auth/v1/user') return route.fulfill(json(session(B).user));
    if (p === '/auth/v1/signup') return route.fulfill(json({ code: 403, error_code: 'unexpected_failure', msg: 'email_signup_closed' }, 403));
    if (p === '/auth/v1/passkeys/registration/options')
      return route.fulfill(
        json({
          challenge_id: 'ch1',
          expires_at: exp,
          options: {
            challenge: Buffer.from('challenge-0123456789abcdef').toString('base64url'),
            rp: { id: 'localhost', name: 'remeed' },
            user: { id: Buffer.from(B).toString('base64url'), name: 'b@test.invalid', displayName: 'b@test.invalid' },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
            timeout: 60000,
            attestation: 'none',
          },
        }),
      );
    if (p === '/auth/v1/passkeys/registration/verify') {
      o.keys = [{ id: 'k1', friendly_name: 'iCloud Keychain', created_at: '2026-12-18T08:00:00Z' }];
      return route.fulfill(json(o.keys[0]));
    }
    if (p.startsWith('/auth/v1/passkeys')) return route.fulfill(json(o.keys ?? []));
    if (new URL(req.url()).pathname === CONSENT_STATE) return route.fulfill(json(AGREED));
    return route.fulfill(json([]));
  });
  await page.addInitScript(
    ([key, s]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2, setupDone: true }, version: 0 }));
      if (s) localStorage.setItem(key, s);
    },
    [SESSION_KEY, o.signedIn ? JSON.stringify(session(B)) : ''] as const,
  );
  return seen;
}

const ON = { external: { google: true, facebook: true, email: true }, passkeys_enabled: true };

test('only the ways the server offers are shown', async ({ page }) => {
  await server(page, { settings: { external: { email: true } } });
  await page.goto('settings/account');
  await expect(page.getByRole('textbox', { name: 'E-mail', exact: true })).toBeVisible();
  await expect(page.getByTestId('sign-in-google')).toHaveCount(0);
  await expect(page.getByTestId('sign-in-passkey')).toHaveCount(0);
});

test('Google: off to its page and back signed in, with a code only this device can use', async ({ page }) => {
  const seen = await server(page, { settings: ON });
  await page.goto('settings/account');
  await expect(page.getByTestId('sign-in-facebook')).toBeVisible();
  await expect(page.getByTestId('sign-in-passkey')).toBeVisible();
  await page.getByTestId('sign-in-google').click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  const go = new URL('https://x' + seen.find((r) => r.path.startsWith('/auth/v1/authorize'))!.path);
  expect(go.searchParams.get('provider')).toBe('google');
  expect(go.searchParams.get('redirect_to')).toMatch(/^http:\/\/localhost:\d+\/auth$/);
  expect(go.searchParams.get('code_challenge_method')).toBe('s256');
  const trade = seen.find((r) => r.path.startsWith('/auth/v1/token'))!;
  expect(trade.path).toContain('grant_type=pkce');
  expect(JSON.parse(trade.body)).toMatchObject({ auth_code: 'c0de' });
  expect(JSON.parse(trade.body).code_verifier).toBeTruthy();
  expect(await page.evaluate((k) => !!localStorage.getItem(k), SESSION_KEY)).toBe(true);
});

test('a cancelled sign-in says so, and leads back', async ({ page }) => {
  await server(page, { settings: ON });
  await page.goto('auth?error=access_denied&error_description=denied');
  await expect(page.getByTestId('auth-problem')).toHaveText('Connexion annulée.');
  await page.getByRole('button', { name: 'Retour', exact: true }).click();
  await expect(page).toHaveURL(/settings\/account/);
});

test('a new account by e-mail, while those are closed, points to the other ways', async ({ page }) => {
  await server(page, { settings: ON });
  await page.goto('settings/account');
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill('new@test.invalid');
  await page.getByRole('textbox', { name: /Mot de passe/ }).fill('0123456789ab');
  await page.getByRole('button', { name: 'Créer mon compte', exact: true }).click();
  await expect(page.getByText(/La création d'un compte par e-mail n'est pas encore ouverte/)).toBeVisible();
});

test('signed in: add Face ID or a security key, and see it listed', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'a virtual authenticator is a Chromium tool');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  const seen = await server(page, { settings: ON, signedIn: true });
  await page.goto('settings/account');
  await expect(page.getByTestId('quick-sign-in')).toBeVisible();
  await expect(page.getByText("Aucune clé d'accès pour l'instant.")).toBeVisible();
  await page.getByTestId('add-passkey').click();
  await expect(page.getByText("Clé d'accès ajoutée : la prochaine fois, connectez-vous avec.")).toBeVisible();
  await expect(page.getByTestId('passkey')).toContainText('iCloud Keychain');
  const sent = JSON.parse(seen.find((r) => r.path === '/auth/v1/passkeys/registration/verify')!.body);
  expect(sent.challenge_id).toBe('ch1');
  expect(sent.credential.response.attestationObject).toBeTruthy();
});
