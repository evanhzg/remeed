import { expect, type Page, test } from '@playwright/test';

// Who saw what, both sides, signed in against a pretend Supabase (helpers as in account.e2e.ts).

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

// Yesterday in Paris (the browser's zone), so never past the pretend session's end.
const day = new Date(Date.now() - 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const paris = (time: string) => {
  const utc = Date.parse(`${day}T${time}:00Z`);
  const hour = (t: number) => Number(new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hour12: false }));
  return new Date(utc - (hour(utc) - Number(time.slice(0, 2))) * 3_600_000);
};

type Server = { share: { owner: string; member: string; scopes: string[] }; views?: object[] | 'missing'; records?: object[]; role?: 'editor' | 'viewer' };

/** Signed in as B, at 15:00. `views`: what share_views holds, or the database without it. Returns the mark_seen calls. */
async function device(page: Page, { share, views = [], records = [], role = 'viewer' }: Server, theme = 'light') {
  const marks: { p_owner: string; p_scopes: string[] }[] = [];
  await page.clock.setFixedTime(paris('15:00'));
  await page.addInitScript(
    ([key, s, o, look]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key, s);
      localStorage.setItem('remeed-theme', look);
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2 }, version: 0 }));
      localStorage.setItem('remeed-sync', JSON.stringify({ userId: o, cursor: null, known: {}, v: 4 }));
    },
    [SESSION_KEY, JSON.stringify(session(B)), B, theme] as const,
  );
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    if (url.pathname === '/rest/v1/rpc/mark_seen') {
      marks.push(req.postDataJSON() as (typeof marks)[number]);
      return route.fulfill({ status: 204, headers });
    }
    if (req.method() !== 'GET') return json([], 201);
    if (url.pathname === '/rest/v1/shares') return json([{ owner_id: share.owner, member_id: share.member, role, scopes: share.scopes, notify: [], created_at: '2026-12-01T00:00:00Z' }]);
    if (url.pathname === '/rest/v1/profiles') return json([{ user_id: A, name: 'Ana' }, { user_id: B, name: 'Béa' }]);
    if (url.pathname === '/rest/v1/share_views') return views === 'missing' ? json({ code: 'PGRST205', message: 'no such table' }, 404) : json(views);
    if (url.pathname === '/rest/v1/records') return json(url.searchParams.get('user_id') === `eq.${share.owner}` && !url.search.includes('store=eq.') ? records : []);
    return json([]);
  });
  return marks;
}

/** The app goes out of sight, or comes back. */
const visibility = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((v) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);

const fromAna = { share: { owner: A, member: B, scopes: ['reminders', 'stock'] } };

test('the member is told, and each opening is noted once, only while on screen', async ({ page }) => {
  const marks = await device(page, fromAna);
  await page.goto(`circle/${A}`);
  await expect(page.getByText('Ana voit quand vous ouvrez son espace.')).toBeVisible();
  await expect.poll(() => marks).toEqual([{ p_owner: A, p_scopes: ['reminders', 'stock'] }]);

  await visibility(page, 'hidden');
  await page.waitForTimeout(300);
  expect(marks).toHaveLength(1);
  // Coming back is opening it again.
  await visibility(page, 'visible');
  await expect.poll(() => marks.length).toBe(2);
});

test('a page loaded out of sight is noted when it is looked at, not before', async ({ page }) => {
  const marks = await device(page, fromAna);
  await page.addInitScript(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }));
  await page.goto(`circle/${A}`);
  await expect(page.getByText('Ana voit quand vous ouvrez son espace.')).toBeVisible();
  await page.waitForTimeout(500);
  expect(marks).toEqual([]);
  await visibility(page, 'visible');
  await expect.poll(() => marks.length).toBe(1);
});

test('the database without it: nothing is said and nothing is sent', async ({ page }) => {
  const marks = await device(page, { ...fromAna, views: 'missing' });
  await page.goto(`circle/${A}`);
  await expect(page.getByText("Ana n’a pas encore de rappel.")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByText(/voit quand vous ouvrez/)).toHaveCount(0);
  expect(marks).toEqual([]);
});

const toAna = { share: { owner: B, member: A, scopes: ['reminders', 'stock', 'lists'] } };

for (const theme of ['light', 'dark']) {
  test(`the owner sees when each person last opened, and each part on tap (${theme})`, async ({ page }) => {
    const views = [
      { member_id: A, scope: 'reminders', seen_at: paris('14:10').toISOString() },
      { member_id: A, scope: 'stock', seen_at: new Date(paris('09:05').getTime() - 86_400_000).toISOString() },
    ];
    await device(page, { ...toAna, views }, theme);
    // On the circle's home, the last time at a glance; on the person's page, each part on tap.
    await page.goto('circle');
    await expect(page.getByTestId('person-seen')).toHaveText("Vu aujourd’hui à 14:10");
    await page.goto(`circle/person?id=${A}`);
    const card = page.getByTestId('at-mine');
    const line = button(page, "Ana · Vu aujourd’hui à 14:10");
    await expect(line).toHaveAttribute('aria-expanded', 'false');
    await line.tap();
    await expect(card.getByTestId('seen-scopes')).toContainText("Rappels : aujourd’hui à 14:10");
    await expect(card.getByTestId('seen-scopes')).toContainText('Stock : hier à 09:05');
    await expect(card.getByTestId('seen-scopes')).toContainText('Listes : pas encore ouvert');
  });
}

test('the owner: someone who has not opened yet', async ({ page }) => {
  await device(page, toAna);
  await page.goto('circle');
  await expect(page.getByTestId('person-seen')).toHaveText('Pas encore ouvert');
});

test('the owner without the database sees their people as before', async ({ page }) => {
  await device(page, { ...toAna, views: 'missing' });
  await page.goto('circle');
  await expect(button(page, 'Réglages pour Ana')).toBeVisible();
  await expect(page.getByTestId('person-seen')).toHaveCount(0);
});

test('a helper’s task on a shared to-do list is kept as written, with no house button', async ({ page }) => {
  const at = '2026-12-01T00:00:00Z';
  const rec = (store: string, data: { id: string }) => ({ user_id: A, store, id: data.id, data, deleted: false, updated_at: at, synced_at: at });
  await device(page, {
    share: { owner: A, member: B, scopes: ['lists'] },
    role: 'editor',
    records: [rec('list', { id: 'l', name: 'Papiers', kind: 'todo', createdAt: 1 } as { id: string }), rec('listItem', { id: 'e', listId: 'l', text: 'Poster', done: false, createdAt: 1, updatedAt: 1 } as { id: string })],
  });
  const written: { data: Record<string, unknown> }[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/rest/v1/records')) written.push(...[r.postDataJSON()].flat());
  });
  await page.goto(`circle/${A}`);
  await expect(page.getByTestId('owner-entry')).toContainText('Poster');
  await expect(page.getByRole('button', { name: /à la maison/i })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Ajouter une tâche' }).fill('3 rue Pasteur : rendre 20 €');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).last().tap();
  await expect.poll(() => written.map((w) => w.data).filter((d) => d?.listId === 'l')).toMatchObject([{ text: '3 rue Pasteur : rendre 20 €' }]);
});

