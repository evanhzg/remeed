import { AGREED, CONSENT_STATE } from './agreed';
import { expect, type Page, test } from '@playwright/test';

// Lists someone else sees, against a pretend Supabase (as in household.e2e.ts): who added and
// who took each entry, and who the list is shared with.

const ME = '00000000-0000-4000-8000-00000000000a';
const MANON = '00000000-0000-4000-8000-00000000000b';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id: ME, aud: 'authenticated', role: 'authenticated', email: 'a@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};

type Data = Record<string, unknown> & { id: string };
const LONG_AGO = '2026-12-01T00:00:00.000Z';
const NOW = Date.now();
const list: Data = { id: 'l', name: 'Courses', kind: 'groceries', createdAt: 1, updatedAt: 2, order: 1 };
const entry = (id: string, text: string, more: object = {}): Data => ({ id, listId: 'l', text, done: false, createdAt: 1, updatedAt: 1, ...more });
const mine = () => [list, entry('milk', 'Lait', { addedBy: MANON }), entry('bread', 'Pain'), entry('eggs', 'Œufs', { done: true, doneAt: NOW - 60_000, doneBy: MANON })];

/** Signed in as the owner, with the list as last synced; the server shares it with Manon (or with nobody). */
async function setup(page: Page, shared: { on: boolean }) {
  const records = [...mine().map((d, i) => ({ user_id: ME, store: i === 0 ? 'list' : 'listItem', id: d.id, data: d, deleted: false, updated_at: LONG_AGO, synced_at: LONG_AGO }))];
  await page.addInitScript(
    ([key, s, l]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key, s);
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2, stockList: false, stockSort: 'urgency' }, version: 0 }));
      const data = JSON.parse(l) as Data[];
      localStorage.setItem('remeed-lists', JSON.stringify({ state: { lists: [data[0]], entries: data.slice(1), history: {}, prices: {}, seeded: true, pharmacySeeded: true }, version: 0 }));
    },
    [SESSION_KEY, JSON.stringify(session), JSON.stringify(mine())] as const,
  );
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    const path = url.pathname.replace('/rest/v1/', '');
    if (url.pathname === CONSENT_STATE) return json(AGREED);
    if (path === 'shares') return json(shared.on && url.searchParams.get('owner_id') === `eq.${ME}` ? [{ owner_id: ME, member_id: MANON, role: 'editor', scopes: ['lists'], notify: [], created_at: LONG_AGO }] : []);
    if (path === 'profiles') return json([{ user_id: ME, name: 'Lucas', color: null }, ...(shared.on ? [{ user_id: MANON, name: 'Manon Petit', color: null }] : [])]);
    if (path === 'records' && req.method() === 'GET') return json(url.searchParams.get('user_id') === `eq.${ME}` ? records : []);
    return json([], req.method() === 'GET' ? 200 : 201);
  });
}

test('on a list shared with Manon, the owner sees who added and who took what, and with whom it is shared', async ({ page }) => {
  const shared = { on: true };
  await setup(page, shared);
  await page.goto('lists/l');
  await expect(page.getByTestId('shared-with')).toHaveText('Partagée avec Manon');
  const row = (name: string) => page.getByTestId('list-entry').filter({ hasText: name });
  await expect(row('Lait').getByTestId('added-by')).toHaveText('ajouté par Manon');
  await expect(page.getByRole('checkbox', { name: 'Lait, ajouté par Manon' })).toBeVisible();
  // My own entry says no name.
  await expect(row('Pain').getByTestId('added-by')).toHaveCount(0);
  await expect(row('Œufs').getByTestId('taken-by')).toHaveText(/^pris par Manon · \d{2}:\d{2}$/);
  // At home, nobody has to fetch it: no "added by".
  await button(page, 'À la maison : Lait').tap();
  await expect(row('Lait').getByTestId('added-by')).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Lait, à la maison' }).tap();
  await expect(row('Lait').getByTestId('added-by')).toHaveText('ajouté par Manon');

  // What I take says when, without my name; put back, the line goes.
  await page.getByRole('checkbox', { name: 'Pain', exact: true }).tap();
  await expect(row('Pain').getByTestId('taken-by')).toHaveText(/^pris · \d{2}:\d{2}$/);
  await page.getByRole('checkbox', { name: /^Pain, pris/ }).tap();
  await expect(row('Pain').getByTestId('taken-by')).toHaveCount(0);

  // Once Manon has left, the list is nobody else's: no names at all.
  shared.on = false;
  await page.reload();
  await expect(page.getByTestId('list-entry').first()).toBeVisible();
  await expect(page.getByTestId('shared-with')).toHaveCount(0);
  await expect(page.getByTestId('added-by')).toHaveCount(0);
  await expect(page.getByTestId('taken-by')).toHaveCount(0);
});
