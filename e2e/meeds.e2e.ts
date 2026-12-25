import type { Page } from '@playwright/test';
import { AGREED, CONSENT_STATE } from './agreed';
import { button, expect, test } from './fixtures';

// Meeds come with remeed design and are counted by the account: a pretend server keeps them here.

const ME = '00000000-0000-4000-8000-00000000000a';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', exp })}.x`,
  token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r',
  user: { id: ME, aud: 'authenticated', role: 'authenticated', email: 'a@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};
const COSTS: Record<string, number> = { trefle: 30, coeur: 30, constellation: 60, ecailles: 60, confettis: 60, carnet: 60, aurore: 90 };
const dayAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

type Server = { days: Record<string, string>; extra: number; opened: { id: string; at: string; cost: number }[]; plan: boolean; stored: boolean; sent: { path: string; body: string }[] };

/** Signed in, with an account that `srv` describes: as supabase/migrations/20270107000000_meeds.sql answers. */
async function account(page: Page, patch: Partial<Server> = {}): Promise<Server> {
  const srv: Server = { days: {}, extra: 0, opened: [], plan: true, stored: true, sent: [], ...patch };
  await page.addInitScript(([s, plan]) => {
    localStorage.setItem('sb-fjhieonjifrtlmqpxpay-auth-token', s);
    if (plan && !localStorage.getItem('remeed-design')) localStorage.setItem('remeed-design', JSON.stringify({ look: null, plan: { active: true, until: null }, selling: false }));
  }, [JSON.stringify(session), srv.plan] as const);
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const state = () => ({ plan: true, stored: srv.stored, balance: srv.stored ? balance() : null, days: srv.stored ? srv.days : {}, extra: srv.extra, opened: srv.opened });
  const balance = () => Object.values(srv.days).reduce((n, d) => n + +d[0] + +d[1] + +d[2] + 3 * +d[3], 0) + srv.extra - srv.opened.reduce((n, o) => n + o.cost, 0);
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    srv.sent.push({ path, body: req.postData() ?? '' });
    if (path === CONSENT_STATE) return json(srv.stored ? AGREED : { ...AGREED, given: false, stored: false });
    if (path === '/rest/v1/rpc/design_state') return json({ active: srv.plan, until: null, selling: false, test: false, withdraw_until: null });
    if (path === '/rest/v1/rpc/stock_push') return json([]);
    if (path === '/rest/v1/rpc/meeds_sync') {
      if (!srv.plan) return json({ plan: false });
      for (const [day, n] of Object.entries((req.postDataJSON() as { p_days: Record<string, string> }).p_days)) srv.days[day] = [...n].map((x, i) => Math.max(+x, +(srv.days[day]?.[i] ?? 0))).join('');
      return json(state());
    }
    if (path === '/rest/v1/rpc/meeds_open') {
      const id = (req.postDataJSON() as { p_piece: string }).p_piece;
      if (!srv.opened.some((o) => o.id === id)) srv.opened.push({ id, at: new Date().toISOString(), cost: COSTS[id] });
      return json(state());
    }
    if (path === '/auth/v1/user') return json(session.user);
    return json([], req.method() === 'GET' ? 200 : 201);
  });
  return srv;
}

/** What this device remembers: `n` closed days (3 meeds each), and more. */
const device = (page: Page, n: number, more: object = {}, design?: object) =>
  page.addInitScript(([days, more, design]) => {
    if (localStorage.getItem('meeds-seeded')) return;
    localStorage.setItem('meeds-seeded', '1');
    const kept: Record<string, string> = {};
    for (let i = 1; i <= days; i++) {
      const day = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      kept[`d:${day}`] = day;
    }
    localStorage.setItem('remeed-meeds', JSON.stringify({ state: { meeds: { spent: [], kept }, ...more }, version: 0 }));
    if (design) localStorage.setItem('remeed-design', JSON.stringify(design));
  }, [n, more, design ?? null] as const);
const water = (page: Page) =>
  page.addInitScript(() => {
    if (localStorage.getItem('remeed-reminders')) return;
    localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: [{ id: 'water', kind: 'custom', title: 'Boire un verre', time: '00:01', everyDays: 1, enabled: true }], dismissed: [] }, version: 1 }));
  });
const balanceOf = (page: Page) => page.getByTestId('meeds-balance');

test('with remeed design, the counter leads to the page, which says how to earn', async ({ page }) => {
  await account(page);
  await page.goto('./');
  await button(page, 'Réglages').tap();
  await expect(page.getByTestId('settings-meeds')).toBeInViewport({ ratio: 1 });
  await page.getByRole('link', { name: '0 meed, Vos récompenses' }).tap();
  await expect(page).toHaveURL(/meeds$/);
  await expect(balanceOf(page)).toContainText('0 meed');
  await expect(page.getByTestId('meeds-how')).toContainText('Un rappel fait');
  await expect(page.getByTestId('meeds-recent')).toContainText('Vos premières meeds');
});

test('a reminder done brings a meed, once, and the account hears a number, not what it was', async ({ page }) => {
  const srv = await account(page);
  await water(page);
  await page.goto('./');
  await button(page, /^Fait( ·|$)/).tap();
  await expect(page.getByTestId('meeds-pop')).toContainText('+1 meed');
  await expect.poll(() => Object.values(srv.days), { timeout: 15_000 }).toEqual(['1000']);
  const told = srv.sent.filter((r) => r.path.endsWith('meeds_sync')).map((r) => r.body).join();
  expect(told).not.toContain('water');
  await page.goto('meeds');
  await expect(balanceOf(page)).toContainText('1 meed');
  await page.reload();
  await expect(balanceOf(page)).toContainText('1 meed');
});

test("a new phone finds the account's meeds, gifts and pieces", async ({ page }) => {
  await account(page, { days: { [dayAgo(1)]: '5531', [dayAgo(200)]: '0001' }, extra: 100, opened: [{ id: 'trefle', at: '2026-12-01T00:00:00Z', cost: 30 }] });
  await page.goto('meeds');
  await expect(balanceOf(page)).toContainText('89 meeds');
  await expect(page.getByTestId('meeds-collection')).toContainText('1 sur 11');
  await expect(button(page, 'Trèfle, À vous')).toBeVisible();
  await expect(page.getByTestId('meeds-recent')).toContainText('+16');
});

test('Réglages says when there are meeds to spend, and the design page leads to them', async ({ page }) => {
  await account(page);
  await device(page, 21);
  await page.goto('settings');
  await expect(page.getByRole('link', { name: '63 meeds, À dépenser' })).toBeVisible();
  await page.getByRole('link', { name: 'remeed design, Actif' }).tap();
  await page.getByTestId('meeds-link').tap();
  await expect(page.getByTestId('meeds-collection')).toBeVisible();
});

test('a piece is tried, opened for good on the account, worn and put away', async ({ page }) => {
  const srv = await account(page);
  await device(page, 21);
  await page.goto('meeds');
  await expect(balanceOf(page)).toContainText('63 meeds');

  // Tried on the whole app, kept nowhere.
  await button(page, 'Constellation, 60 meeds').tap();
  await expect(page.locator('[data-ground="constellation"]').last()).toBeAttached();
  await page.reload();
  await expect(page.getByTestId('meeds-collection')).toContainText('0 sur 11');
  await expect(page.locator('[data-ground="constellation"]')).toHaveCount(0);

  // Too dear: tried all the same.
  await button(page, 'Aurore, 90 meeds').tap();
  await expect(page.locator('[data-halo="aurore"]').last()).toBeAttached();
  await expect(button(page, 'Ouvrir Aurore pour 90 meeds')).toBeDisabled();
  await expect(page.getByTestId('pieces-halo')).toContainText('Encore 27 meeds.');

  await button(page, 'Écailles, 60 meeds').tap();
  await button(page, 'Ouvrir Écailles pour 60 meeds').tap();
  await expect(balanceOf(page)).toContainText('3 meeds');
  await expect(button(page, 'Écailles, À vous')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('meeds-collection')).toContainText('1 sur 11');
  expect(srv.opened.map((o) => o.id)).toEqual(['ecailles']);

  // Kept on every page; the halo that was only tried is gone.
  await page.goto('./');
  await expect(page.locator('[data-ground="ecailles"]').first()).toBeAttached();
  await expect(page.locator('[data-halo]')).toHaveCount(0);

  await page.goto('design');
  await expect(page.getByTestId('look-editor')).toContainText('Motif en place : Écailles');
  await button(page, 'Points').tap();
  await expect(page.locator('[data-ground="ecailles"]')).toHaveCount(0);
  await page.goto('meeds');
  await button(page, 'Écailles, À vous').tap();
  await expect(page.locator('[data-ground="ecailles"]').last()).toBeAttached();
  await expect(balanceOf(page)).toContainText('3 meeds');
});

test('signed out, nothing is spent and the page says so', async ({ page }) => {
  await device(page, 21, {}, { look: null, plan: { active: true, until: null }, selling: false });
  await page.goto('meeds');
  await button(page, 'Écailles, 60 meeds').tap();
  await button(page, 'Ouvrir Écailles pour 60 meeds').tap();
  await expect(page.getByTestId('pieces-motif')).toContainText("Ça n'est pas passé, et rien n'a été dépensé.");
  await expect(balanceOf(page)).toContainText('63 meeds');
});

test('kept on the device: no day is sent, and pieces still open', async ({ page }) => {
  const srv = await account(page, { stored: false, extra: 10 });
  await device(page, 21);
  await page.goto('meeds');
  await expect(balanceOf(page)).toContainText('73 meeds');
  await button(page, 'Trèfle, 30 meeds').tap();
  await button(page, 'Ouvrir Trèfle pour 30 meeds').tap();
  await expect(balanceOf(page)).toContainText('43 meeds');
  expect(srv.opened.map((o) => o.id)).toEqual(['trefle']);
  for (const r of srv.sent.filter((r) => r.path.endsWith('meeds_sync'))) expect(JSON.parse(r.body)).toEqual({ p_days: {} });
});

test('trying a piece ends when another page is opened', async ({ page }) => {
  await account(page);
  await device(page, 21);
  await page.goto('meeds');
  await button(page, 'Confettis, 60 meeds').tap();
  await expect(page.locator('[data-ground="confettis"]').last()).toBeAttached();
  await button(page, 'Titres, angles et fond').tap();
  await expect(page.getByTestId('look-editor')).toBeVisible();
  await expect(page.locator('[data-ground="confettis"]')).toHaveCount(0);
});

test('without remeed design: no count, no pop, and what was earned and opened is said to be kept', async ({ page }) => {
  await water(page);
  await device(page, 21, { pieces: [{ id: 'carnet', at: '2026-12-01T00:00:00.000Z', cost: 60 }] }, { look: null, extra: { motif: 'carnet' }, plan: { active: false, until: null }, selling: false });
  await page.goto('./');
  await button(page, /^Fait( ·|$)/).tap();
  // Still remembered, without a word: it will be there with the plan.
  await expect.poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('remeed-meeds')!).state.meeds.kept).some((k) => k.startsWith('r:water')))).toBe(true);
  await expect(page.getByTestId('meeds-pop')).toHaveCount(0);
  await page.goto('settings');
  await expect(page.getByTestId('settings-design')).toBeVisible();
  await expect(page.getByTestId('settings-meeds')).toHaveCount(0);
  await page.goto('meeds');
  await expect(balanceOf(page)).toHaveText('meeds');
  await expect(page.getByTestId('design-link')).toContainText('Les meeds font partie de remeed design');
  await expect(page.getByTestId('meeds-kept')).toContainText('Vos 4 meeds sont gardées');
  await expect(page.getByTestId('meeds-kept')).toContainText('La pièce que vous avez ouverte est gardée');
  await expect(page.locator('[data-ground="points"]').last()).toBeAttached();
  await expect(page.locator('[data-ground="carnet"]')).toHaveCount(0);
});

test('colours opened with meeds before run to their end, then the choice is kept, not drawn', async ({ page }) => {
  const until = new Date(Date.now() + 5 * 86_400_000).toISOString();
  await device(page, 21, { meeds: { spent: [{ at: dayAgo(25) + 'T10:00:00.000Z', what: 'lagon', cost: 60, until }], kept: {} } }, { look: { colors: 'lagon' }, plan: null, selling: false, unlocked: [{ colors: 'lagon', until }] });
  await page.goto('meeds');
  await expect(page.getByTestId('meeds-look-lagon')).toContainText("Ouverte jusqu'au");
  await expect(page.getByTestId('meeds-looks').getByRole('button')).toHaveCount(2);
  const accent = () => button(page, 'Ajout rapide').evaluate((el) => [el, ...el.querySelectorAll('*')].map((x) => getComputedStyle(x).backgroundColor).filter((c) => c !== 'rgba(0, 0, 0, 0)').join(' '));
  const lagon = await accent();
  await page.evaluate(() => {
    const past = new Date(Date.now() - 1000).toISOString();
    const m = JSON.parse(localStorage.getItem('remeed-meeds')!);
    m.state.meeds.spent[0].until = past;
    localStorage.setItem('remeed-meeds', JSON.stringify(m));
    const d = JSON.parse(localStorage.getItem('remeed-design')!);
    d.unlocked[0].until = past;
    localStorage.setItem('remeed-design', JSON.stringify(d));
  });
  await page.reload();
  await expect(page.getByTestId('meeds-looks')).toHaveCount(0);
  await expect.poll(accent).not.toBe(lagon);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-design')!).look.colors)).toBe('lagon');
});
