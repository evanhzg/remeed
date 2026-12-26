import { AGREED, CONSENT_STATE } from './agreed';
import { expect, type Page, test } from '@playwright/test';

// A shared household stock, against a pretend Supabase that keeps rows and counts like
// public.stock_change and public.stock_push (the rules themselves: supabase/tests/household_stock.sql).

const ME = '00000000-0000-4000-8000-00000000000b';
const HOST = '00000000-0000-4000-8000-00000000000a';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const field = (page: Page, name: string | RegExp) => page.getByRole('textbox', { name, exact: typeof name === 'string' });

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id: ME, aud: 'authenticated', role: 'authenticated', email: 'b@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};

type Data = Record<string, unknown> & { id: string };
type Row = { user_id: string; store: string; id: string; data: Data | null; deleted: boolean; updated_at: string; synced_at: string };
const LONG_AGO = '2026-12-01T00:00:00.000Z';
const row = (user_id: string, store: string, data: Data): Row => ({ user_id, store, id: data.id, data, deleted: false, updated_at: LONG_AGO, synced_at: LONG_AGO });
const item = (id: string, name: string, more: object = {}): Data => ({ id, name, icon: 'cube', unit: 'u', qty: 10, minQty: 2, leadDays: 7, createdAt: 1, type: 'supply', ...more });

/** The device: signed in, holding `items` as last synced. */
async function device(page: Page, items: Data[] = [], more: Record<string, unknown> = {}) {
  await page.addInitScript(
    ([key, s, list, extra]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key, s);
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2, stockList: false, stockSort: 'urgency' }, version: 0 }));
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: JSON.parse(list), moves: [] }, version: 2 }));
      for (const [k, v] of Object.entries(JSON.parse(extra) as Record<string, unknown>)) localStorage.setItem(k, JSON.stringify(v));
    },
    [SESSION_KEY, JSON.stringify(session), JSON.stringify(items), JSON.stringify(more)] as const,
  );
}

type Share = { role?: 'editor' | 'viewer'; scopes?: string[] };
async function server(page: Page, rows: Row[], share: Share | null = {}) {
  const state = { rows, down: false, share };
  let clock = Date.now();
  const stamp = () => new Date(++clock).toISOString();
  const find = (user: string, store: string, id: string) => state.rows.find((r) => r.user_id === user && r.store === store && r.id === id);
  const write = (user_id: string, store: string, id: string, data: Data | null, deleted = false, updated_at = stamp()) => {
    const old = find(user_id, store, id);
    const next = { user_id, store, id, data, deleted, updated_at, synced_at: stamp() };
    if (old) Object.assign(old, next);
    else state.rows.push(next);
  };
  /** Like public.stock_change, by whoever `by` is. */
  const change = (id: string, delta: number, move: Data, by?: string) => {
    const at = find(HOST, 'item', id);
    if (!at?.data || state.share === null || (by === ME && state.share.role === 'viewer')) return null;
    const data = { ...at.data, qty: Math.max(0, (at.data.qty as number) + delta) };
    write(HOST, 'item', id, data);
    write(HOST, 'move', move.id, { ...move, itemId: id, delta, at: Date.now(), ...(by ? { by } : {}) });
    return data;
  };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (state.down) return route.abort();
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    const path = url.pathname.replace('/rest/v1/', '');
    if (url.pathname === CONSENT_STATE) return json(AGREED);
    if (path === 'shares') return json(state.share && url.searchParams.get('member_id') ? [{ owner_id: HOST, member_id: ME, role: 'editor', scopes: ['stock', 'lists'], notify: [], created_at: LONG_AGO, ...state.share }] : []);
    if (path === 'profiles') return json([{ user_id: HOST, name: 'Ana', color: null }, { user_id: ME, name: 'Bob', color: null }]);
    const body = req.method() === 'POST' ? req.postDataJSON() : null;
    if (path === 'rpc/stock_change') {
      const data = change(body.p_item, body.p_delta, body.p_move, ME);
      return data ? json({ item: data, applied: true }) : json({ code: 'P0002', message: 'not_found' }, 400);
    }
    if (path === 'rpc/stock_edit') {
      const data = { ...find(HOST, 'item', body.p_item)!.data!, ...body.p_patch };
      write(HOST, 'item', body.p_item, data);
      return json(data);
    }
    if (path === 'rpc/stock_push') {
      const written: string[] = [];
      for (const r of body.p_rows as { id: string; data: Data; deleted: boolean; updated_at: string; base: string | null }[]) {
        const old = find(ME, 'item', r.id);
        if (old && old.updated_at !== r.base) continue;
        write(ME, 'item', r.id, r.data, r.deleted, r.updated_at);
        written.push(r.id);
      }
      return json(written);
    }
    if (path === 'records' && body) {
      for (const r of [body].flat() as Row[]) write(r.user_id ?? ME, r.store, r.id, r.store === 'move' && r.user_id === HOST ? { ...r.data!, by: ME, at: Date.now() } : r.data, r.deleted);
      return json([], 201);
    }
    if (path !== 'records') return json([], req.method() === 'GET' ? 200 : 201);
    const q = url.searchParams;
    const eq = (k: string) => q.get(k)?.replace(/^eq\./, '');
    const since = q.get('synced_at')?.replace(/^gt\./, '');
    const field = (r: Row, k: string) => String((r.data as Record<string, unknown> | null)?.[k] ?? '');
    const out = state.rows.filter(
      (r) =>
        r.user_id === eq('user_id') &&
        // What its owner keeps is never sent to anyone else.
        (r.user_id === ME || (state.share !== null && r.data?.private !== true)) &&
        (!q.get('store')?.startsWith('eq.') || r.store === eq('store')) &&
        (!q.get('store')?.startsWith('in.') || q.get('store')!.includes(r.store)) &&
        (!q.get('id') || q.get('id')!.includes(r.id)) &&
        (!q.get('deleted') || !r.deleted) &&
        (!since || r.synced_at > since) &&
        (!q.get('data->>itemId')?.startsWith('eq.') || field(r, 'itemId') === eq('data->>itemId')) &&
        (!q.get('data->>listId') || field(r, 'listId') === eq('data->>listId')) &&
        (!q.get('data->>done') || field(r, 'done') === eq('data->>done')),
    );
    if (q.get('order')?.startsWith('data->>at.desc')) out.sort((a, b) => Number(b.data!.at) - Number(a.data!.at));
    return json(out.slice(0, Number(q.get('limit') ?? Infinity)));
  });
  return { state, find, write, change, down: (on: boolean) => void (state.down = on) };
}

const ofAna = () => [
  row(HOST, 'item', item('strips', 'Bandelettes', { qty: 1, box: { size: 50 } })),
  row(HOST, 'item', item('gauze', 'Compresses')),
  row(HOST, 'item', item('secret', 'Affaire privée', { private: true })),
  row(HOST, 'list', { id: 'ph', name: 'Pharmacie', kind: 'pharmacy', createdAt: 1, updatedAt: 1, order: 1 }),
];
const qtyOf = (page: Page, name: string) => page.getByTestId('item-card').filter({ hasText: name });

test("a member changes someone's stock from their own Stock tab, and none of it stays on their phone", async ({ page }) => {
  const mine = item('mine', 'Mes pansements');
  await device(page, [mine]);
  const s = await server(page, [row(ME, 'item', mine), ...ofAna()]);
  await page.goto('stock');
  await expect(page.getByText('Mes pansements')).toBeVisible();
  await button(page, 'Chez Ana').tap();
  const strips = qtyOf(page, 'Bandelettes');
  await expect(strips).toBeVisible();
  await expect(page.getByText('Mes pansements')).toHaveCount(0);
  await expect(page.getByText('Affaire privée')).toHaveCount(0);

  // Ana takes some meanwhile: this phone still shows 10, and nothing is lost.
  s.change('gauze', -4, { id: 'ana-1', reason: 'use' });
  const gauze = qtyOf(page, 'Compresses');
  await gauze.getByRole('button', { name: '+1' }).tap();
  await expect(gauze.getByText('7', { exact: true })).toBeVisible();
  expect(s.find(HOST, 'item', 'gauze')!.data!.qty).toBe(7);

  await strips.getByRole('button', { name: '+1 boîte (50)' }).tap();
  await expect(strips.getByText('51', { exact: true })).toBeVisible();
  expect(s.state.rows.find((r) => r.store === 'move' && r.data!.boxes === 1)!.data).toMatchObject({ delta: 50, reason: 'restock', by: ME });

  // The side is remembered on this device; Ana's things are not kept there.
  await page.reload();
  await expect(qtyOf(page, 'Compresses')).toBeVisible();
  const kept = await page.evaluate(() => JSON.stringify(localStorage));
  expect(kept).toContain('Mes pansements');
  expect(kept).not.toContain('Compresses');
  await button(page, 'Le mien').tap();
  await expect(page.getByText('Mes pansements')).toBeVisible();
});

test("an item running low goes on the host's own pharmacy list, once", async ({ page }) => {
  await device(page);
  const s = await server(page, ofAna());
  await page.goto(`stock?chez=${HOST}`);
  await button(page, 'Ajouter à Pharmacie').tap();
  await expect(button(page, 'Sur la liste')).toBeVisible();
  const sent = s.state.rows.filter((r) => r.store === 'listItem');
  expect(sent.map((r) => r.data)).toEqual([expect.objectContaining({ listId: 'ph', itemId: 'strips', text: 'Bandelettes', qty: 1, unit: 'boîte', done: false, addedBy: ME })]);
  expect(sent[0].user_id).toBe(HOST);
});

test("someone else's history is asked for a page at a time (R051)", async ({ page }) => {
  await device(page);
  await server(page, [...ofAna(), ...Array.from({ length: 50 }, (_, i) => row(HOST, 'move', { id: `h${i}`, itemId: 'gauze', delta: -1, reason: 'use', at: Date.now() - (i + 1) * 86_400_000 }))]);
  const asked: string[] = [];
  page.on('request', (r) => {
    const q = new URL(r.url()).searchParams;
    if (q.get('data->>itemId')?.startsWith('eq.') && r.method() === 'GET') asked.push(q.get('limit')!);
  });
  await page.goto(`item/gauze?owner=${HOST}`);
  const lines = page.getByTestId('move-by');
  await expect(lines).toHaveCount(3);
  expect([...new Set(asked)]).toEqual(['23']);
  await button(page, 'Voir plus').tap();
  await expect(lines).toHaveCount(23);
  await button(page, 'Voir plus').tap();
  await expect(lines).toHaveCount(43);
  // All of it is here: the count is known again.
  await button(page, 'Voir les 7 autres').tap();
  await expect(lines).toHaveCount(50);
});

test('"See more" stays while the next page is read, and a late answer is dropped (R051)', async ({ page }) => {
  await device(page);
  await server(page, [...ofAna(), ...Array.from({ length: 50 }, (_, i) => row(HOST, 'move', { id: `h${i}`, itemId: 'gauze', delta: -1, reason: 'use', at: Date.now() - (i + 1) * 86_400_000 }))]);
  // Reads of the history can be held, then let go in any order.
  const held: { limit: string; go: () => void }[] = [];
  let hold = false;
  await page.route(/records\?.*data-%3E%3EitemId=eq/, async (route) => {
    if (hold && route.request().method() === 'GET') await new Promise<void>((go) => held.push({ limit: new URL(route.request().url()).searchParams.get('limit')!, go }));
    await route.fallback();
  });
  await page.goto(`item/gauze?owner=${HOST}`);
  const lines = page.getByTestId('move-by');
  await expect(lines).toHaveCount(3);
  hold = true;
  // A change: the first page is read again, slowly.
  await button(page, /^−1 Compresses/).tap();
  await expect.poll(() => held.map((h) => h.limit)).toEqual(['23']);
  await button(page, 'Voir plus').tap();
  await expect(lines).toHaveCount(23);
  await expect(button(page, 'Voir plus')).toBeVisible();
  await expect.poll(() => held.map((h) => h.limit)).toEqual(['23', '43']);
  const done = page.waitForResponse((r) => r.url().includes('limit=23'));
  held[1].go();
  await expect.poll(async () => lines.count()).toBe(23);
  held[0].go();
  await done;
  await expect(button(page, 'Voir plus')).toBeVisible();
});

test('a low-stock notification opens the item: who changed it, the count and the threshold', async ({ page }) => {
  await device(page);
  const s = await server(page, [
    ...ofAna(),
    row(HOST, 'move', { id: 'm1', itemId: 'gauze', delta: -2, reason: 'use', at: Date.now() - 86_400_000 }),
  ]);
  await page.goto(`item/gauze?owner=${HOST}`);
  await expect(page.getByText('Chez Ana')).toBeVisible();
  await expect(page.getByTestId('move-by')).toHaveText(['Ana, −2, hier']);
  await field(page, 'Quantité comptée (u)').fill('12');
  await field(page, 'Prévenir à partir de').fill('4');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByText('Enregistré.')).toBeVisible();
  await expect(page.getByTestId('move-by').first()).toHaveText("Vous, +2, aujourd’hui");
  expect(s.find(HOST, 'item', 'gauze')!.data).toMatchObject({ qty: 12, minQty: 4 });
  await expect(button(page, /Supprimer/)).toHaveCount(0);

  // An item that is private, or gone.
  await page.goto(`item/secret?owner=${HOST}`);
  await expect(page.getByTestId('stock-state')).toContainText("n’est plus partagé");
});

test('an editor adds an item, by hand and by scanning', async ({ page }) => {
  await device(page);
  const s = await server(page, ofAna());
  await page.route(/openfoodfacts|fda\.gov/, (r) => r.abort());
  await page.goto(`stock?chez=${HOST}`);
  await button(page, 'Ajouter').tap();
  await expect(page.getByText('Ajouter chez Ana')).toBeVisible();
  await button(page, /Tout le reste/).tap();
  await field(page, 'Nom').fill('Piles');
  await field(page, 'Quantité').fill('4');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('move-by')).toHaveText(["Vous, +4, aujourd’hui"]);
  expect(s.state.rows.find((r) => r.data?.name === 'Piles')).toMatchObject({ user_id: HOST, store: 'item', data: { qty: 4 } });

  await page.goto('stock');
  await button(page, 'Scanner').tap();
  await field(page, 'Code').fill('4006381333931');
  await button(page, 'Utiliser ce code').tap();
  await field(page, 'Nom').fill('Savon');
  await button(page, 'Ajouter au stock').tap();
  await expect(page.getByTestId('scan-note')).toHaveText('Savon ajouté chez Ana');
  expect(s.state.rows.find((r) => r.data?.name === 'Savon')).toMatchObject({ user_id: HOST, data: { codes: ['4006381333931'] } });
  expect(await page.evaluate(() => localStorage.getItem('remeed-v1'))).not.toContain('Savon');
});

test('a member sees whom the host\'s items are for, and may pick a name already used there (R068)', async ({ page }) => {
  await device(page);
  const noah = { id: 'pnoah', name: 'Noah', color: '#d0704a' };
  const s = await server(page, [...ofAna(), row(HOST, 'item', item('ins', 'Insuline Noah', { for: noah }))]);
  await page.goto(`stock?chez=${HOST}`);
  await expect(page.getByTestId('item-card').filter({ hasText: 'Insuline Noah' }).getByLabel('Pour Noah', { exact: true })).toBeVisible();
  // On the item's page too.
  await page.getByTestId('item-card').filter({ hasText: 'Insuline Noah' }).getByRole('link').first().tap();
  await expect(page).not.toHaveURL(/stock/);
  await expect(page.getByTestId('item-card').filter({ visible: true })).toHaveCount(0);
  await expect(page.getByLabel('Pour Noah', { exact: true }).filter({ visible: true })).toHaveCount(1);
  await page.goto(`stock?chez=${HOST}`);
  await button(page, 'Ajouter').tap();
  await button(page, /Tout le reste/).tap();
  await field(page, 'Nom').fill('Lancettes');
  const row_ = page.getByTestId('for-row');
  // The names on that stock, never the host's list of people, and nobody to add there.
  await expect(row_.getByRole('button')).toHaveText([/Sans nom$/, /Noah$/]);
  await button(page, 'Pour Noah').tap();
  await button(page, 'Enregistrer').tap();
  await expect.poll(() => s.state.rows.find((r) => r.data?.name === 'Lancettes')?.data?.for).toEqual(noah);
  expect(s.state.rows.find((r) => r.data?.name === 'Lancettes')).toMatchObject({ user_id: HOST, store: 'item' });
});

test('a viewer only looks', async ({ page }) => {
  await device(page);
  await server(page, ofAna(), { role: 'viewer' });
  await page.goto(`stock?chez=${HOST}`);
  await expect(qtyOf(page, 'Compresses')).toContainText('10 u');
  await expect(page.getByText('Vous pouvez consulter ce stock.', { exact: false })).toBeVisible();
  // The steppers, boxes and list buttons carry the item's name too (a11y.e2e.ts): matched by how they start.
  for (const name of [/^[+−]1 /, 'Ajouter', 'Scanner', /^Ajouter à Pharmacie/]) await expect(button(page, name)).toHaveCount(0);
  await page.goto(`item/gauze?owner=${HOST}`);
  await expect(page.getByTestId('shared-qty')).toHaveText('10 u');
  await expect(button(page, 'Enregistrer')).toHaveCount(0);
});

test('without network it says so and shows no old quantity; a share that ends closes it', async ({ page }) => {
  await device(page);
  const s = await server(page, ofAna());
  await page.goto(`stock?chez=${HOST}`);
  await expect(qtyOf(page, 'Compresses')).toBeVisible();
  s.down(true);
  await qtyOf(page, 'Compresses').getByRole('button', { name: '+1' }).tap();
  await expect(page.getByTestId('stock-state')).toContainText('Pas de connexion');
  await expect(page.getByTestId('item-card')).toHaveCount(0);
  expect(s.find(HOST, 'item', 'gauze')!.data!.qty).toBe(10);
  s.down(false);
  await button(page, 'Réessayer').tap();
  await expect(qtyOf(page, 'Compresses')).toContainText('10');

  // The phone knows it is offline: said at once.
  await page.context().setOffline(true);
  await expect(page.getByTestId('stock-state')).toContainText('Pas de connexion', { timeout: 2000 });
  await page.context().setOffline(false);
  await expect(qtyOf(page, 'Compresses')).toContainText('10');

  s.state.share = null;
  await page.reload();
  await expect(page.getByTestId('item-card')).toHaveCount(0);
  await expect(button(page, 'Chez Ana')).toHaveCount(0);
});

test('the host, offline while someone else restocks: both changes count, and the history says who', async ({ page }) => {
  const before = item('pads', 'Pansements', { box: { size: 20 } });
  // Taken here, offline, since the last sync: 10 → 7. Meanwhile Ana added a box: 10 → 30.
  await device(page, [{ ...before, qty: 7 }], {
    'remeed-sync': { userId: ME, cursor: LONG_AGO, known: { 'item/pads': 'as-it-was' }, base: { 'item/pads': { data: before, at: LONG_AGO } }, v: 18 },
  });
  const now = new Date().toISOString();
  const s = await server(page, [
    { ...row(ME, 'item', { ...before, qty: 30 }), updated_at: now, synced_at: now },
    { ...row(ME, 'move', { id: 'a1', itemId: 'pads', delta: 20, boxes: 1, reason: 'restock', at: Date.now() - 86_400_000, by: HOST }), updated_at: now, synced_at: now },
  ]);
  await page.goto('item/pads');
  await expect(page.getByText('27', { exact: true })).toBeVisible();
  await expect.poll(() => s.find(ME, 'item', 'pads')!.data!.qty).toBe(27);
  await expect(page.getByTestId('move-by')).toContainText('Ana, +1 boîte, hier');

  // Kept from the circle, then shared again.
  await button(page, 'Détails').tap();
  await button(page, 'Garder pour moi').tap();
  await expect(page.getByTestId('keep-to-myself')).toContainText('ne voient plus cet article');
  await expect.poll(() => s.find(ME, 'item', 'pads')!.data!.private, { timeout: 15_000 }).toBe(true);
  await page.goto('stock');
  await expect(page.getByTestId('item-private')).toBeVisible();
});
