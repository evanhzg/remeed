import type { Locator, Page } from '@playwright/test';
import { AGREED, CONSENT_STATE } from './agreed';
import { button, expect, field, test } from './fixtures';

// PR14b (R068): the people looked after, and whom stock, reminders and lists are for.

const item = (id: string, name: string, extra: object = {}) => ({ id, name, icon: 'cube', unit: 'cp', qty: 12, minQty: 1, leadDays: 7, createdAt: Date.now() - 1000, type: 'other', ...extra });
const MAMIE = { id: 'pmamie', name: 'Mamie', color: '#4f7cdb' };

async function seed(page: Page, { tagged = false } = {}) {
  await page.addInitScript(
    ({ items, reminders, people }) => {
      if (localStorage.getItem('people-seeded')) return;
      localStorage.setItem('people-seeded', '1');
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
      localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders, dismissed: [] }, version: 1 }));
      if (people) localStorage.setItem('remeed-lists', JSON.stringify({ state: { lists: [{ id: 'l1', name: 'Courses de Mamie', kind: 'groceries', createdAt: 1, updatedAt: 1, for: people.list[0] && { id: people.list[0].id, name: people.list[0].name, color: people.list[0].color } }], entries: [] }, version: 0 }));
      if (people) localStorage.setItem('remeed-people', JSON.stringify({ state: { people }, version: 0 }));
    },
    {
      items: [item('d', 'Doliprane', tagged ? { for: MAMIE } : {}), item('b', 'Bandelettes')],
      reminders: [{ id: 'r1', kind: 'custom', title: 'Promener le chien', time: '08:00', everyDays: 1, enabled: true, createdAt: Date.now() - 86_400_000, updatedAt: 1, ...(tagged ? { for: MAMIE } : {}) }],
      people: tagged ? { main: { name: '', at: 1 }, list: [{ ...MAMIE, kind: 'person', at: 1 }] } : null,
    },
  );
}

const pill = (page: Page | Locator, name: string) => page.getByLabel(`Pour ${name}`, { exact: true });
const card = (page: Page, name: string) => page.getByTestId('item-card').filter({ hasText: name });

async function addPerson(page: Page, name: string, pet = false) {
  const sheet = page.getByTestId('person-sheet');
  await field(page, 'Prénom').fill(name);
  if (pet) await sheet.getByRole('button', { name: 'Animal' }).or(sheet.getByRole('radio', { name: 'Animal' })).first().tap();
  await sheet.getByRole('button', { name: 'Ajouter', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
}

test.describe('without an account', () => {
  test.use({ guest: true });
  test('a person and a pet are added, an item and a reminder tagged, and the tags are still there after a reload', async ({ page }) => {
    await seed(page);
    await page.goto('settings/people');
    await button(page, 'Ajouter une personne ou un animal').tap();
    await addPerson(page, 'Mamie');
    await button(page, 'Ajouter une personne ou un animal').tap();
    await addPerson(page, 'Filou', true);
    await expect(button(page, 'Mamie, Personne')).toBeVisible();
    await expect(button(page, 'Filou, Animal')).toBeVisible();

    await page.goto('item/d');
    await button(page, 'Détails').tap();
    await button(page, 'Pour Mamie').tap();
    await expect(button(page, 'Pour Mamie')).toHaveAttribute('aria-pressed', 'true');

    await page.goto('reminder?id=r1');
    await button(page, 'Pour Filou').tap();
    await button(page, 'Enregistrer').tap();
    await expect(page).not.toHaveURL(/reminder/);

    await page.reload();
    await page.goto('stock');
    await expect(pill(card(page, 'Doliprane'), 'Mamie')).toBeVisible();
    await expect(card(page, 'Bandelettes').getByTestId('name-pill')).toHaveCount(0);
    await page.goto('plan');
    await expect(page.getByTestId('reminder-row').filter({ hasText: 'Promener le chien' }).getByLabel('Pour Filou', { exact: true })).toBeVisible();
  });
});

test('renaming someone renames their things; removing them asks with a count and keeps the things', async ({ page }) => {
  await seed(page, { tagged: true });
  await page.goto('settings/people');
  await button(page, 'Mamie, Personne').tap();
  await field(page, 'Prénom').fill('Mamy');
  await page.getByTestId('person-sheet').getByRole('button', { name: 'Enregistrer' }).tap();
  await page.goto('stock');
  await expect(pill(card(page, 'Doliprane'), 'Mamy')).toBeVisible();
  await page.goto('plan');
  await expect(page.getByLabel('Pour Mamy', { exact: true })).toBeVisible();

  await page.goto('settings/people');
  await button(page, 'Mamy, Personne').tap();
  await button(page, 'Retirer').tap();
  await expect(page.getByTestId('person-sheet').getByRole('alert')).toContainText('Retirer Mamy\u00a0? 1 article, 1 rappel et 1 liste restent, sans le nom.');
  await button(page, 'Retirer Mamy').tap();
  await expect(button(page, 'Mamy, Personne')).toHaveCount(0);
  await page.goto('stock');
  await expect(card(page, 'Doliprane')).toBeVisible();
  await expect(card(page, 'Doliprane').getByTestId('name-pill')).toHaveCount(0);
  const reminders = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-reminders')!).state.reminders as { for?: unknown }[]);
  expect(reminders[0].for).toBeUndefined();
});

test('"+ Person" on a half-filled add form keeps what was typed, and the new person is chosen', async ({ page }) => {
  await seed(page);
  await page.goto('add');
  await page.getByRole('button', { name: /Autre/ }).first().tap();
  await field(page, 'Nom').fill('Croquettes');
  await field(page, 'Marque').fill('Royal');
  await button(page, 'Ajouter une personne ou un animal').tap();
  await addPerson(page, 'Filou', true);
  await expect(field(page, 'Nom')).toHaveValue('Croquettes');
  await expect(field(page, 'Marque')).toHaveValue('Royal');
  await expect(button(page, 'Pour Filou')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Retour')).toBeVisible();
  await expect(pill(page, 'Filou').first()).toBeVisible();
});

test('a name typed in the person sheet is not lost by closing it', async ({ page }) => {
  await seed(page);
  await page.goto('settings/people');
  await button(page, 'Ajouter une personne ou un animal').tap();
  await field(page, 'Prénom').fill('Léo');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('person-sheet')).toBeVisible();
  await expect(field(page, 'Prénom')).toHaveValue('Léo');
});

test.describe('in English, at 360 px with the largest text', () => {
  test.use({ locale: 'en-US' });
  test('the people page and the For row are in English and whole', async ({ page }) => {
    await seed(page, { tagged: true });
    await page.addInitScript(() => localStorage.setItem('remeed-text-size', 'larger'));
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('settings/people');
    await expect(page.getByText('Main person', { exact: true })).toBeVisible();
    await expect(button(page, 'Mamie, Person')).toBeVisible();
    await page.goto('reminder?id=r1');
    const row = page.getByTestId('for-row');
    for (const name of ['For Me', 'For Mamie', 'Add a person or pet']) await expect(row.getByRole('button', { name, exact: true })).toBeVisible();
    const out = await row.evaluate((el) => [...el.querySelectorAll('[role="button"]')].filter((b) => b.getBoundingClientRect().right > window.innerWidth + 1).length);
    expect(out).toBe(0);
  });
});

test('a long name stays whole in the For row on a 360 px phone zoomed to 200 %', async ({ page }) => {
  const long = 'Marie-Christine Delacroix-Lefèvre';
  await page.addInitScript((name) => {
    if (localStorage.getItem('long-seeded')) return;
    localStorage.setItem('long-seeded', '1');
    localStorage.setItem('remeed-people', JSON.stringify({ state: { people: { main: { name: '', at: 1 }, list: [{ id: 'plong', name, color: '#4f7cdb', kind: 'person', at: 1 }] } }, version: 0 }));
  }, long);
  await page.setViewportSize({ width: 180, height: 400 });
  await page.goto('reminder');
  const chip = page.getByTestId('for-row').getByRole('button', { name: `Pour ${long}` });
  await expect(chip).toBeVisible();
  const box = await chip.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(181);
  expect(await chip.evaluate((el) => [...el.querySelectorAll('div')].some((d) => d.scrollWidth > d.clientWidth + 1))).toBe(false);
});

/* ---------- Sync: the account's people meet this phone's ---------- */

const ME = '00000000-0000-4000-8000-00000000000a';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', exp })}.x`,
  token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r',
  user: { id: ME, aud: 'authenticated', role: 'authenticated', email: 'a@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};

test('signing in merges the account\'s people with this phone\'s: all are listed, a rename reaches the pill, and all go back online', async ({ page }) => {
  const T = '2026-12-20T00:00:00.000Z';
  // Online: Mamie renamed Mamy on another phone, and Papi added there.
  const online = { main: { name: '', at: 0 }, list: [{ id: 'pmamie', name: 'Mamy', color: '#4f7cdb', kind: 'person', at: 5000 }, { id: 'ppapi', name: 'Papi', color: '#4e9a64', kind: 'person', at: 5000 }] };
  const pushed: { store: string; id: string; data: unknown }[] = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.addInitScript((s) => localStorage.setItem('sb-fjhieonjifrtlmqpxpay-auth-token', s), JSON.stringify(session));
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (url.pathname === CONSENT_STATE) return json(AGREED);
    if (url.pathname === '/auth/v1/user') return json(session.user);
    if (url.pathname === '/rest/v1/records' && req.method() === 'GET') {
      // One page, then nothing after its cursor.
      return json(url.searchParams.get('synced_at') ? [] : [{ store: 'settings', id: 'people', data: online, deleted: false, updated_at: T, synced_at: T }]);
    }
    if (url.pathname === '/rest/v1/records' && req.method() === 'POST') pushed.push(...(req.postDataJSON() as typeof pushed));
    if (url.pathname === '/rest/v1/rpc/stock_push') return json([]);
    return json([], req.method() === 'GET' ? 200 : 201);
  });
  // This phone: Mamie and Léo, from before the rename, and Mamie's Doliprane.
  await page.addInitScript((mamie) => {
    if (localStorage.getItem('sync-seeded')) return;
    localStorage.setItem('sync-seeded', '1');
    localStorage.setItem('remeed-people', JSON.stringify({ state: { people: { main: { name: '', at: 0 }, list: [{ ...mamie, kind: 'person', at: 1000 }, { id: 'pleo', name: 'Léo', color: '#d0704a', kind: 'person', at: 1000 }] } }, version: 0 }));
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [{ id: 'd', name: 'Doliprane', icon: 'cube', unit: 'cp', qty: 12, minQty: 1, leadDays: 7, createdAt: 1, type: 'other', for: mamie }], moves: [] }, version: 2 }));
  }, MAMIE);

  await page.goto('settings/people');
  for (const name of ['Mamy', 'Léo', 'Papi']) await expect(button(page, `${name}, Personne`)).toBeVisible({ timeout: 20_000 });
  await expect(button(page, 'Mamie, Personne')).toHaveCount(0);
  await page.goto('stock');
  await expect(pill(card(page, 'Doliprane'), 'Mamy')).toBeVisible();
  await expect
    .poll(() => {
      const row = pushed.filter((r) => r.store === 'settings' && r.id === 'people').at(-1);
      return ((row?.data as { list?: { name: string }[] } | undefined)?.list ?? []).map((p) => p.name).sort();
    }, { timeout: 20_000 })
    .toEqual(['Léo', 'Mamy', 'Papi']);
});

test('the main person\'s name shows what is saved, and follows a name given in another tab while not typed in', async ({ page }) => {
  const label = 'Son prénom (vide\u00a0: «\u00a0Moi\u00a0»)';
  await page.addInitScript(() => {
    if (localStorage.getItem('main-seeded')) return;
    localStorage.setItem('main-seeded', '1');
    localStorage.setItem('remeed-people', JSON.stringify({ state: { people: { main: { name: 'Noah', at: 1 }, list: [] } }, version: 0 }));
  });
  await page.goto('settings/people');
  await expect(field(page, label)).toHaveValue('Noah');
  // The same name changed elsewhere (another tab here; another phone through sync).
  const other = await page.context().newPage();
  await other.goto('settings/people');
  await field(other, label).fill('Noé');
  await expect(field(page, label)).toHaveValue('Noé', { timeout: 10_000 });
  await other.close();
});
