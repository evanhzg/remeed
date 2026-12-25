import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';
import { AGREED, CONSENT_STATE } from './agreed';

test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-12T09:00:00Z') }));

type Saved = { kind: string; value: number; insulin?: string; note?: string };
const entries = (page: Page): Promise<Saved[]> => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-diabetes') ?? '{}').state?.entries ?? []);

test('a link with save=1 asks once, then saves', async ({ page }) => {
  await page.goto('log?carbs=45&insulin=4,5&type=rapid&glucose=142&note=Midi&save=1');
  const card = page.getByTestId('link-confirm');
  await expect(card).toContainText('Glucides 45 g');
  await expect(card).toContainText('4,5 U rapide');
  expect(await entries(page)).toHaveLength(0);
  await button(page, 'Enregistrer').tap();
  await expect.poll(() => entries(page)).toHaveLength(3);
  expect((await entries(page)).every((e) => e.note === 'Midi')).toBe(true);
});

test('a link never picks the insulin type, and without save=1 only fills the form', async ({ page }) => {
  await page.goto('log?insulin=6&save=1');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await button(page, 'Lente').tap();
  await button(page, 'Enregistrer').tap();
  await expect.poll(() => entries(page)).toMatchObject([{ kind: 'insulin', value: 6, insulin: 'basal' }]);

  await page.goto('log?carbs=30&note=Go%C3%BBter');
  await expect(field(page, 'Glucides (g)')).toHaveValue('30');
  await expect(field(page, 'Note')).toHaveValue('Goûter');
  expect(await entries(page)).toHaveLength(1);
});

test('a usual meal is logged again in one tap, and can be taken back', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-diabetes')) return;
    const e = (id: string, day: string) => ({ id, at: `2027-01-${day}T11:00:00.000Z`, kind: 'carbs', value: 60, note: 'Pâtes' });
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: [e('a', '10'), e('b', '11')] }, version: 0 }));
  });
  await page.goto('log');
  await expect(page.getByText('Vos habituels')).toBeVisible();
  await button(page, 'Noter Pâtes · 60 g').tap();
  await expect.poll(() => entries(page)).toHaveLength(3);
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  await expect.poll(() => entries(page)).toHaveLength(2);
});

test('Réglages → Raccourcis lists the links and the steps', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('settings/shortcuts');
  await expect(page.getByText('Sur iPhone')).toBeVisible();
  await expect(page.getByText('Sur Android')).toBeVisible();
  await button(page, 'Copier le lien : Noter des glucides').tap();
  await expect(button(page, 'Copié')).toBeVisible();
});

test('a save=1 link that is out of bounds opens the form, which stays while it is corrected', async ({ page }) => {
  await page.goto('log?carbs=4500&save=1');
  await field(page, 'Glucides (g)').fill('45');
  await expect(field(page, 'Glucides (g)')).toBeVisible();
  await expect(page.getByTestId('link-confirm')).toHaveCount(0);
});

/* ---------- The chat field, signed in against a pretend Supabase ---------- */

const A = '00000000-0000-4000-8000-00000000000a';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.parse('2027-01-13T00:00:00Z') / 1000);
const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: A, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id: A, aud: 'authenticated', role: 'authenticated', email: 'a@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};

test('the chat field offers to log a health note instead of sending it', async ({ page }) => {
  const sent: string[] = [];
  await page.addInitScript(
    ([s]) => localStorage.setItem('sb-fjhieonjifrtlmqpxpay-auth-token', s),
    [JSON.stringify(session)] as const,
  );
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (new URL(req.url()).pathname === CONSENT_STATE) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(AGREED) });
    if (req.method() === 'POST' && new URL(req.url()).pathname === '/rest/v1/messages') sent.push(req.postData() ?? '');
    return route.fulfill({ status: req.method() === 'GET' ? 200 : 201, headers: cors, contentType: 'application/json', body: '[]' });
  });
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}`);
  const box = field(page, 'Message');
  await box.fill('pizza, 6 u');
  const chips = page.getByTestId('quick-log');
  await expect(chips).toContainText('Quelle insuline');
  await chips.getByRole('button', { name: 'Noter dans mon suivi : 6 U rapide' }).tap();
  await expect(box).toHaveValue('');
  await expect.poll(() => entries(page)).toMatchObject([{ kind: 'insulin', value: 6, insulin: 'rapid', note: 'Pizza' }]);
  await page.getByTestId('done-bubble').getByRole('button', { name: 'Annuler' }).tap();
  await expect.poll(() => entries(page)).toHaveLength(0);
  await expect(box).toHaveValue('pizza, 6 u');
  await box.fill('glycémie 142');
  await expect(chips.getByRole('button', { name: 'Noter dans mon suivi : Glycémie 142 mg/dL' })).toBeVisible();
  expect(sent).toEqual([]);
});

test('the chat field reads an 80 U dose back, and a double tap saves nothing', async ({ page }) => {
  await page.addInitScript(([s]) => localStorage.setItem('sb-fjhieonjifrtlmqpxpay-auth-token', s), [JSON.stringify(session)] as const);
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (new URL(req.url()).pathname === CONSENT_STATE) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(AGREED) });
    return route.fulfill({ status: req.method() === 'GET' ? 200 : 201, headers: cors, contentType: 'application/json', body: '[]' });
  });
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}`);
  await field(page, 'Message').fill('glycémie 480, 80 u rapide');
  const chips = page.getByTestId('quick-log');
  await chips.getByRole('button', { name: /^Noter dans mon suivi/ }).dblclick();
  const ask = page.getByTestId('chat-confirm-dose');
  await expect(ask.or(chips.getByRole('button', { name: /^Noter dans mon suivi/ }))).toBeVisible();
  expect(await entries(page)).toHaveLength(0);
  if (!(await ask.isVisible())) await chips.getByRole('button', { name: /^Noter dans mon suivi/ }).tap();
  await expect(ask).toContainText('C’est plus de 25 U');
  await ask.getByRole('button', { name: 'Oui, enregistrer 80 U' }).tap();
  await expect.poll(() => entries(page)).toHaveLength(2);
  await expect(page.getByTestId('escalation')).toContainText('cétones');
});
