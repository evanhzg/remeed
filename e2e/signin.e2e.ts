import { expect, type Page, test } from '@playwright/test';

// Signing in against a pretend Supabase: a wrong password is told as one, anything else is not.

async function server(page: Page, token: { status: number; contentType: string; body: string }, sent: string[] = []) {
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (new URL(req.url()).pathname === '/auth/v1/token') {
      sent.push(req.postData() ?? '');
      return route.fulfill({ ...token, headers: cors });
    }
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

test('fields filled by AutoFill, unseen by the app, still sign in', async ({ page }) => {
  const sent: string[] = [];
  await server(page, { status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'invalid_credentials', msg: 'Invalid login credentials' }) }, sent);
  await page.goto('settings/account');
  const signInButton = page.getByRole('button', { name: 'Se connecter', exact: true });
  // Never greyed out for what the fields seem to hold.
  await expect(signInButton).toBeEnabled();
  // Like iPhone AutoFill: the text is put in, without the input event the app listens to.
  await page.evaluate(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const [mail, pass] = document.querySelectorAll('input');
    set.call(mail, 'autofill@test.invalid');
    set.call(pass, 'from-the-keychain');
  });
  await signInButton.click();
  await expect(page.getByText('E-mail ou mot de passe incorrect.')).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(JSON.parse(sent[0])).toMatchObject({ email: 'autofill@test.invalid', password: 'from-the-keychain' });
});

test('a tap with fields missing says what is needed', async ({ page }) => {
  const sent: string[] = [];
  await server(page, { status: 400, contentType: 'application/json', body: '{}' }, sent);
  await page.goto('settings/account');
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill('a@test.invalid');
  await page.getByRole('textbox', { name: /Mot de passe/ }).fill('short');
  await page.getByRole('button', { name: 'Créer mon compte', exact: true }).click();
  await expect(page.getByText('Entrez votre e-mail et un mot de passe de 10 caractères ou plus.')).toBeVisible();
  expect(sent).toHaveLength(0);
});
