import { expect, type Page, test } from '@playwright/test';

// Signing in against a pretend Supabase: a wrong password is told as one, anything else is not.

async function server(page: Page, token: { status: number; contentType: string; body: string }) {
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (new URL(req.url()).pathname === '/auth/v1/token') return route.fulfill({ ...token, headers: cors });
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '[]' });
  });
  await page.addInitScript(() => {
    if (localStorage.getItem('test-ready')) return;
    localStorage.setItem('test-ready', '1');
    localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2 }, version: 0 }));
  });
}

async function signIn(page: Page) {
  await page.goto('settings/account');
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill('a@test.invalid');
  await page.getByRole('textbox', { name: /Mot de passe/ }).fill('0123456789ab');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
}

test('a wrong password says so', async ({ page }) => {
  await server(page, { status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) });
  await signIn(page);
  await expect(page.getByText('E-mail ou mot de passe incorrect.')).toBeVisible();
});

test('a server that answers with a web page is not blamed on the password', async ({ page }) => {
  await server(page, { status: 405, contentType: 'text/html', body: '<html><body>405 Not Allowed</body></html>' });
  await signIn(page);
  await expect(page.getByText('Le serveur ne répond pas. Vérifiez la connexion et réessayez.')).toBeVisible();
  await expect(page.getByText('E-mail ou mot de passe incorrect.')).toHaveCount(0);
});

test('no network is not blamed on the password either', async ({ page }) => {
  await server(page, { status: 503, contentType: 'text/plain', body: '' });
  await page.route(/\/auth\/v1\/token/, (r) => r.abort());
  await signIn(page);
  await expect(page.getByText('Le serveur ne répond pas. Vérifiez la connexion et réessayez.')).toBeVisible();
});
