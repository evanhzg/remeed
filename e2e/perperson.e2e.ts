import type { Page } from '@playwright/test';
import { AGREED, CONSENT_STATE } from './agreed';
import { button, expect, field, test } from './fixtures';

// PR14d (R081): the summary for the doctor, the stock to share and the emergency card, per person.

const NOW = Date.now();
const med = (id: string, name: string, extra: object = {}) => ({ id, name, icon: 'medkit', unit: 'comprimé', qty: 12, minQty: 2, leadDays: 3, createdAt: NOW - 1000, type: 'medication', usagePerDay: 2, ...extra });
const MAMIE = { id: 'pmamie', name: 'Mamie', color: '#4e9a64' };
const FILOU = { id: 'pfilou', name: 'Filou', color: '#d0704a' };

async function seed(page: Page) {
  await page.addInitScript(
    ({ items, people }) => {
      if (localStorage.getItem('perperson-seeded')) return;
      localStorage.setItem('perperson-seeded', '1');
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
      localStorage.setItem('remeed-people', JSON.stringify({ state: { people }, version: 0 }));
    },
    {
      items: [med('d', 'Doliprane', { for: MAMIE }), med('k', 'Kardégic', { for: MAMIE }), med('v', 'Ventoline'), { ...med('b', 'Bandelettes'), type: 'supply', qty: 1, minQty: 5, usagePerDay: undefined, for: MAMIE }],
      people: { main: { name: '', at: 1 }, list: [{ ...MAMIE, kind: 'person', at: 1, conditions: ['parkinson'] }, { ...FILOU, kind: 'pet', at: 1 }] },
    },
  );
}

const report = (page: Page) => page.getByTestId('report');
const choice = (page: Page, name: string) => page.getByTestId('person-choice').getByRole('button', { name, exact: true });

test('a summary for Mamie lists only her treatments; one unticked is left out; "Ce qui reste" adds what is left', async ({ page }) => {
  await seed(page);
  await page.goto('report');
  // The main person's summary: their own treatment, not Mamie's.
  await expect(report(page)).toContainText('Ventoline');
  await expect(report(page)).not.toContainText('Doliprane');

  await choice(page, 'Mamie').tap();
  await expect(report(page)).toContainText('Pour Mamie');
  await expect(report(page)).toContainText('Parkinson');
  await expect(report(page)).toContainText('Doliprane');
  await expect(report(page)).toContainText('Kardégic');
  await expect(report(page)).not.toContainText('Ventoline');

  await page.getByTestId('report-lines').getByRole('checkbox', { name: /Kardégic/ }).tap();
  await expect(report(page)).not.toContainText('Kardégic');
  await expect(report(page)).toContainText('Doliprane');

  await button(page, 'Ce qui reste').tap();
  await expect(report(page)).toContainText(/Doliprane.*\(12 comprimés, ≈ 6 jours, jusqu’au /);
});

test('Mamie\'s emergency card has her name, her treatments and her contacts; the main card stays as it was; a pet\'s has no blood group', async ({ page }) => {
  await seed(page);
  await page.goto('emergency');
  await expect(button(page, 'Remplir ma carte')).toBeVisible();
  await choice(page, 'Mamie').tap();
  await button(page, 'Remplir la carte de Mamie').tap();
  await expect(field(page, 'Nom').first()).toHaveValue('Mamie');
  const meds = page.getByTestId('emergency-meds');
  await expect(meds.getByRole('button', { name: 'Doliprane' })).toHaveAttribute('aria-pressed', 'true');
  await expect(meds.getByRole('button', { name: 'Ventoline' })).toHaveCount(0);
  // Happy with what it starts with: it can be saved as it is.
  await expect(button(page, 'Enregistrer')).toBeEnabled();
  await field(page, 'Allergies').fill('Pénicilline');
  await button(page, 'Enregistrer').tap();
  const card = page.getByTestId('emergency-card');
  await expect(card).toContainText('Mamie');
  await expect(card).toContainText('Pénicilline');
  await expect(card).toContainText('Doliprane');

  // Kept, and the main person's card untouched.
  await page.reload();
  await expect(button(page, 'Remplir ma carte')).toBeVisible();
  await choice(page, 'Mamie').tap();
  await expect(page.getByTestId('emergency-card')).toContainText('Pénicilline');

  await choice(page, 'Filou').tap();
  await button(page, 'Remplir la carte de Filou').tap();
  await expect(page.getByText('Groupe sanguin')).toHaveCount(0);
  await expect(page.getByPlaceholder('Vétérinaire')).toBeVisible();
});

test('"Partager le stock" for Mamie: what is left of each, until when, and what to buy', async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => void ((window as unknown as { copied: string }).copied = t) }, configurable: true });
  });
  await page.goto('stock');
  await page.getByTestId('person-switch').filter({ visible: true }).getByRole('button', { name: 'Mamie', exact: true }).tap();
  await button(page, 'Partager le stock').tap();
  await expect(page.getByText('Copié\u00a0: collez-le dans un message.')).toBeVisible();
  const text = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(text.split('\n')[0]).toBe('Stock de Mamie');
  expect(text).toMatch(/• Doliprane\u00a0: 12 comprimés, ≈ 6 jours, jusqu’au /);
  expect(text).toContain('À acheter\n• Bandelettes');
  expect(text).not.toContain('Ventoline');
});

test.describe('in English', () => {
  test.use({ locale: 'en-US' });

  test('at 360 px with large text, the summary\'s choices and lines stay whole', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await seed(page);
    await page.goto('report');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; } * { font-size: inherit; }' });
    await choice(page, 'Mamie').tap();
    await expect(report(page)).toContainText('For Mamie');
    await button(page, 'What’s left').tap();
    const line = page.getByTestId('report-lines').getByRole('checkbox', { name: /Doliprane/ });
    await expect(line).toBeVisible();
    const box = await line.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(361);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});

/* ---------- The cards have a setting of their own (settings/people-cards, D-53) ---------- */

const cardOf = (name: string, allergies: string) => ({ name, allergies, meds: [], people: [] });

test('a treatment moved to someone else can still be taken off a card; a pet\'s card shows no blood group', async ({ page }) => {
  await seed(page);
  await page.addInitScript((cards) => localStorage.getItem('remeed-people-cards') || localStorage.setItem('remeed-people-cards', JSON.stringify({ state: { cards }, version: 0 })), {
    pmamie: { card: { ...cardOf('Mamie', 'Pénicilline'), meds: ['d'] }, at: 1 },
    pfilou: { card: { ...cardOf('Filou', 'Aucune'), blood: 'O+' }, at: 1 },
  });
  // Doliprane is Filou's now, but still on Mamie's card.
  await page.addInitScript(() => {
    const raw = JSON.parse(localStorage.getItem('remeed-v1')!);
    raw.state.items = raw.state.items.map((i: { id: string }) => (i.id === 'd' ? { ...i, for: { id: 'pfilou', name: 'Filou', color: '#d0704a' } } : i));
    localStorage.setItem('remeed-v1', JSON.stringify(raw));
  });
  await page.goto('emergency');
  await choice(page, 'Filou').tap();
  await expect(page.getByTestId('emergency-card')).toContainText('Aucune');
  await expect(page.getByTestId('emergency-card')).not.toContainText('O+');
  await choice(page, 'Mamie').tap();
  await expect(page.getByTestId('emergency-card')).toContainText('Doliprane');
  await button(page, 'Modifier').tap();
  const chip = page.getByTestId('emergency-meds').getByRole('button', { name: 'Doliprane' });
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await chip.tap();
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('emergency-card')).not.toContainText('Doliprane');
});

test('a card that a first build kept on the person is moved to its own setting', async ({ page }) => {
  await page.addInitScript((mamie) => {
    if (localStorage.getItem('moved-seeded')) return;
    localStorage.setItem('moved-seeded', '1');
    localStorage.setItem('remeed-people', JSON.stringify({ state: { people: { main: { name: '', at: 1 }, list: [{ ...mamie, kind: 'person', at: 3, card: { name: 'Mamie', allergies: 'Pénicilline', meds: [], people: [] } }] } }, version: 0 }));
  }, MAMIE);
  await page.goto('emergency');
  await choice(page, 'Mamie').tap();
  await expect(page.getByTestId('emergency-card')).toContainText('Pénicilline');
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-people-cards') ?? '{}').state?.cards?.pmamie?.card?.allergies);
  expect(kept).toBe('Pénicilline');
  const onPeople = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('remeed-people')!).state.people));
  expect(onPeople).not.toContain('Pénicilline');
});

const ME = '00000000-0000-4000-8000-00000000000a';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', exp })}.x`,
  token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r',
  user: { id: ME, aud: 'authenticated', role: 'authenticated', email: 'a@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};

test('an older app\'s settings/people leaves the cards alone; the account\'s cards and this phone\'s are put together', async ({ page }) => {
  const T = '2026-12-20T00:00:00.000Z';
  // Online: Mamie renamed Mamy by an older app (a later time, no card), and the cards setting with hers.
  const online = {
    people: { main: { name: '', at: 0 }, list: [{ ...MAMIE, name: 'Mamy', kind: 'person', at: 9000 }, { id: 'pleo', name: 'Léo', color: '#4f7cdb', kind: 'person', at: 1 }] },
    cards: { pmamie: { card: cardOf('Mamie', 'Pénicilline'), at: 5000 } },
  };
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
    if (url.pathname === '/rest/v1/records' && req.method() === 'GET')
      return json(url.searchParams.get('synced_at') ? [] : [
        { store: 'settings', id: 'people', data: online.people, deleted: false, updated_at: T, synced_at: T },
        { store: 'settings', id: 'people-cards', data: online.cards, deleted: false, updated_at: T, synced_at: T },
      ]);
    if (url.pathname === '/rest/v1/records' && req.method() === 'POST') pushed.push(...(req.postDataJSON() as typeof pushed));
    if (url.pathname === '/rest/v1/rpc/stock_push') return json([]);
    return json([], req.method() === 'GET' ? 200 : 201);
  });
  // This phone: Léo's card.
  await page.addInitScript(() => {
    if (localStorage.getItem('cards-seeded')) return;
    localStorage.setItem('cards-seeded', '1');
    localStorage.setItem('remeed-people-cards', JSON.stringify({ state: { cards: { pleo: { card: { name: 'Léo', allergies: 'Arachide', meds: [], people: [] }, at: 100 } } }, version: 0 }));
  });
  await page.goto('emergency');
  await expect(choice(page, 'Mamy')).toBeVisible({ timeout: 20_000 });
  await choice(page, 'Mamy').tap();
  await expect(page.getByTestId('emergency-card')).toContainText('Pénicilline');
  await choice(page, 'Léo').tap();
  await expect(page.getByTestId('emergency-card')).toContainText('Arachide');
  await expect
    .poll(() => Object.keys((pushed.filter((r) => r.store === 'settings' && r.id === 'people-cards').at(-1)?.data as object | undefined) ?? {}).sort(), { timeout: 20_000 })
    .toEqual(['pleo', 'pmamie']);
  expect(JSON.stringify(pushed.filter((r) => r.store === 'settings' && r.id === 'people'))).not.toContain('Pénicilline');
});

