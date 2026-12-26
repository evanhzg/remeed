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

/* ---------- A list shared with me (Manon), from Lucas ---------- */

const memberSession = {
  ...session,
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: MANON, role: 'authenticated', exp })}.x`,
  user: { ...session.user, id: MANON, email: 'b@test.invalid' },
};
type Row = { user_id: string; store: string; id: string; data: Data; deleted: boolean; updated_at: string; synced_at: string };

/** Signed in as Manon; Lucas (ME above) shares his lists with her, as `share` says (null: not any more). */
async function member(page: Page, share: { role?: 'editor' | 'viewer' } | null = {}, own: Data[] = []) {
  const state = { share, down: false, lose: 0, posts: [] as string[], rows: mine().map((d, i): Row => ({ user_id: ME, store: i === 0 ? 'list' : 'listItem', id: d.id, data: d, deleted: false, updated_at: LONG_AGO, synced_at: LONG_AGO })) };
  await page.addInitScript(
    ([key, s, o]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key, s);
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2, stockList: false, stockSort: 'urgency' }, version: 0 }));
      const lists = JSON.parse(o) as Data[];
      localStorage.setItem('remeed-lists', JSON.stringify({ state: { lists, entries: [], history: {}, prices: {}, seeded: true, pharmacySeeded: true }, version: 0 }));
    },
    [SESSION_KEY, JSON.stringify(memberSession), JSON.stringify(own)] as const,
  );
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (state.down) return route.abort();
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    const path = url.pathname.replace('/rest/v1/', '');
    const q = url.searchParams;
    if (url.pathname === CONSENT_STATE) return json(AGREED);
    if (path === 'shares') return json(state.share && q.get('member_id') === `eq.${MANON}` ? [{ owner_id: ME, member_id: MANON, role: 'editor', scopes: ['lists'], notify: [], created_at: LONG_AGO, ...state.share }] : []);
    if (path === 'profiles') return json([{ user_id: ME, name: 'Lucas', color: null }, { user_id: MANON, name: 'Manon', color: null }]);
    if (path === 'records' && req.method() === 'POST') {
      for (const r of [req.postDataJSON()].flat() as Row[]) {
        if (r.user_id !== ME) continue;
        if (!state.share || state.share.role === 'viewer') return json({ code: '42501', message: 'denied' }, 403);
        const old = state.rows.find((x) => x.user_id === ME && x.store === r.store && x.id === r.id);
        if (old) old.data = r.data;
        else state.rows.push({ ...r, deleted: false, updated_at: LONG_AGO, synced_at: LONG_AGO });
        state.posts.push(r.id);
      }
      // Written, but the answer never comes back.
      if (state.lose > 0) {
        state.lose--;
        return route.abort();
      }
      return json([], 201);
    }
    // An update of an entry still there (`deleted=eq.false`): the rows it changed come back.
    if (path === 'records' && req.method() === 'PATCH') {
      if (q.get('user_id') !== `eq.${ME}`) return json([]);
      if (!state.share || state.share.role === 'viewer') return json({ code: '42501', message: 'denied' }, 403);
      const row = state.rows.find((x) => `eq.${x.store}` === q.get('store') && `eq.${x.id}` === q.get('id') && !x.deleted);
      if (!row) return json([]);
      row.data = (req.postDataJSON() as { data: Data }).data;
      state.posts.push(row.id);
      if (state.lose > 0) {
        state.lose--;
        return route.abort();
      }
      return json([{ id: row.id }]);
    }
    if (path === 'records') {
      const user = q.get('user_id')?.replace(/^eq\./, '');
      return json(user === ME && state.share ? state.rows.filter((r) => q.get('store')?.includes(r.store)) : []);
    }
    return json([], req.method() === 'GET' ? 200 : 201);
  });
  return state;
}
const theirRow = (s: { rows: Row[] }, text: string) => s.rows.find((r) => r.data.text === text)?.data;

test("Lucas's list is in Manon's own Lists tab, on the same screen as hers, and none of it enters her own lists", async ({ page }) => {
  const s = await member(page);
  await page.goto('plan?tab=lists');
  const shared = page.getByTestId('shared-lists');
  await expect(shared).toContainText('Partagées avec moi');
  await expect(shared.getByTestId('list-owner')).toHaveText('de Lucas');
  await shared.getByRole('link', { name: /Courses/ }).tap();

  await expect(page.getByRole('heading', { name: 'Courses' })).toBeVisible();
  await expect(page.getByTestId('shared-owner')).toHaveText('Liste de Lucas');
  // Aisles, suggestions from what the list has had, the add field and the discussion.
  await expect(page.getByTestId('to-buy').getByText('Frais')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Discussion' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Ajouter un article' }).fill('beurre');
  await page.getByRole('textbox', { name: 'Ajouter un article' }).press('Enter');
  await expect(page.getByTestId('list-entry').filter({ hasText: 'Beurre' })).toBeVisible();
  await expect.poll(() => theirRow(s, 'Beurre')?.addedBy).toBe(MANON);
  await page.getByRole('checkbox', { name: 'Pain', exact: true }).tap();
  await expect.poll(() => theirRow(s, 'Pain')?.doneBy).toBe(MANON);
  // What Lucas added shows no name: it is his list. Mine says when, without my name.
  await expect(page.getByTestId('list-entry').filter({ hasText: 'Pain' }).getByTestId('taken-by')).toHaveText(/^pris · \d{2}:\d{2}$/);

  // No rename, categories or deleting: only "put all back".
  await button(page, 'Options de Courses').tap();
  await expect(page.getByTestId('list-sheet').getByRole('button', { name: 'Tout remettre à prendre' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Nom de la liste' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Supprimer la liste' })).toHaveCount(0);
  await page.getByTestId('list-sheet').getByRole('button', { name: 'Fermer' }).tap();
  // An entry: its text and amount, never deleted.
  await button(page, /^Modifier Lait/).tap();
  await expect(page.getByTestId('entry-sheet').getByRole('textbox', { name: 'Article' })).toBeVisible();
  await expect(page.getByTestId('entry-sheet').getByRole('button', { name: 'Supprimer' })).toHaveCount(0);
  await expect(page.getByTestId('entry-sheet').getByRole('textbox', { name: 'Note' })).toHaveCount(0);

  // Her own lists hold nothing of his.
  const own = await page.evaluate(() => localStorage.getItem('remeed-lists') ?? '');
  expect(own).not.toContain('Beurre');
  expect(own).not.toContain('Pain');
});

test('a viewer gets the same screen, read only', async ({ page }) => {
  await member(page, { role: 'viewer' });
  await page.goto(`lists/l?owner=${ME}`);
  await expect(page.getByTestId('shared-owner')).toHaveText('Lucas vous laisse voir cette liste');
  await expect(page.getByTestId('list-entry')).toHaveCount(3);
  await expect(page.getByRole('textbox', { name: 'Ajouter un article' })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Pain', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Options de Courses' })).toHaveCount(0);
  // Nothing to edit: a row is not read out as an edit button.
  await expect(page.getByRole('button', { name: /^Modifier/ })).toHaveCount(0);
});

test('offline, she ticks 3 and adds 1 at once; back online Lucas gets all 4 exactly once, even after a lost answer (V17)', async ({ page }) => {
  const s = await member(page);
  s.rows.push({ user_id: ME, store: 'listItem', id: 'rice', data: entry('rice', 'Riz'), deleted: false, updated_at: LONG_AGO, synced_at: LONG_AGO });
  await page.goto(`lists/l?owner=${ME}`);
  await expect(page.getByTestId('list-entry')).toHaveCount(4);
  s.down = true;
  await page.reload();
  await expect(page.getByTestId('shared-offline')).toHaveText(/^Hors ligne · vu à \d{2}:\d{2} · vos changements partiront au retour du réseau$/);
  for (const name of ['Lait', 'Pain', 'Riz']) await page.getByRole('checkbox', { name, exact: true }).tap();
  const field = page.getByRole('textbox', { name: 'Ajouter un article' });
  await field.fill('beurre');
  await field.press('Enter');
  // Shown at once, waiting on the phone; nothing reached Lucas.
  await expect(page.getByTestId('list-entry').filter({ hasText: 'beurre' })).toHaveCount(1);
  await expect(page.getByRole('checkbox', { name: /^Riz, pris/ })).toBeVisible();
  await expect(page.getByTestId('shared-waiting')).toHaveText('4 changements en attente d’envoi');
  expect(s.posts).toEqual([]);

  s.down = false;
  s.lose = 1;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByTestId('shared-waiting')).toHaveCount(0, { timeout: 20_000 });
  for (const text of ['Lait', 'Pain', 'Riz']) expect(theirRow(s, text)).toMatchObject({ done: true, doneBy: MANON });
  expect(s.rows.filter((r) => /^beurre$/i.test(String(r.data.text)))).toHaveLength(1);
  expect(new Set(s.posts).size).toBe(4);
});

test('Lucas stops sharing while she is offline: her changes come back "Not sent", with Delete (V18)', async ({ page }) => {
  const s = await member(page);
  await page.goto(`lists/l?owner=${ME}`);
  await expect(page.getByTestId('list-entry')).toHaveCount(3);
  s.down = true;
  await page.getByRole('checkbox', { name: 'Pain', exact: true }).tap();
  await expect(page.getByRole('checkbox', { name: /^Pain, pris/ })).toBeVisible();
  s.share = null;
  s.down = false;
  await page.goto('plan?tab=lists');
  const notSent = page.getByTestId('not-sent');
  await expect(notSent).toContainText('Pas envoyé\u00a0: vous n’avez plus accès à cette liste.');
  await expect(notSent).toContainText('Pain');
  await expect(page.getByTestId('list-card')).toHaveCount(0);
  await button(page, 'Supprimer le changement pas envoyé').tap();
  await expect(page.getByTestId('shared-lists')).toHaveCount(0);
  expect(theirRow(s, 'Pain')).toMatchObject({ done: false });
});

test('signing out with changes still waiting warns first, then erases them with the copy (V19)', async ({ page }) => {
  const s = await member(page);
  await page.goto(`lists/l?owner=${ME}`);
  await expect(page.getByTestId('list-entry')).toHaveCount(3);
  s.down = true;
  await page.getByRole('checkbox', { name: 'Pain', exact: true }).tap();
  await page.goto('settings/account');
  await button(page, 'Se déconnecter').tap();
  await expect(page.getByTestId('unsent-shared')).toHaveText('1 modification d’une liste partagée avec vous n’est pas envoyée\u00a0: se déconnecter la fait perdre.');
  await button(page, 'Se déconnecter sans effacer').tap();
  await expect(page.getByRole('textbox', { name: 'E-mail' })).toBeVisible();
  const kept = await page.evaluate(() => localStorage.getItem('remeed-shared-lists') ?? '');
  expect(kept).not.toContain('Pain');
  expect(kept).not.toContain(MANON);
});

test('on Lucas’s page under My circle, a list that starts over shows what was ticked before today as to do, and a tap ticks it', async ({ page }) => {
  const s = await member(page);
  s.rows[0].data = { ...s.rows[0].data, repeat: { every: 'day' } };
  const bread = s.rows.find((r) => r.id === 'bread')!;
  bread.data = { ...bread.data, done: true, doneAt: NOW - 2 * 86_400_000, doneBy: ME };
  await page.goto(`circle/${ME}`);
  const pain = page.getByTestId('owner-entry').filter({ hasText: 'Pain' }).getByRole('button', { name: 'Pain', exact: true });
  // Shown as to do, one tap records that she did it (it was a put-back before).
  await pain.tap();
  await expect.poll(() => theirRow(s, 'Pain')?.doneBy).toBe(MANON);
  expect(theirRow(s, 'Pain')).toMatchObject({ done: true });
});

test('signed out, a link to a list shared with her asks to sign in first', async ({ page }) => {
  await member(page);
  // The same phone, signed out (in another tab, or long ago).
  await page.addInitScript((key) => localStorage.removeItem(key), SESSION_KEY);
  await page.goto(`lists/l?owner=${ME}`);
  await expect(page.getByText('Connectez-vous d’abord\u00a0: le partage passe par votre compte.')).toBeVisible();
});

test('with no network the last copy opens; once Lucas stops sharing it is gone', async ({ page }) => {
  const s = await member(page);
  await page.goto(`lists/l?owner=${ME}`);
  await expect(page.getByTestId('list-entry')).toHaveCount(3);
  s.down = true;
  await page.reload();
  await expect(page.getByTestId('list-entry')).toHaveCount(3);
  await expect(page.getByTestId('shared-offline')).toHaveText(/^Hors ligne · vu à \d{2}:\d{2} · vos changements partiront au retour du réseau$/);
  // An editor still adds and ticks offline: it waits on the phone.
  await expect(page.getByRole('textbox', { name: 'Ajouter un article' })).toBeVisible();

  s.down = false;
  s.share = null;
  await page.reload();
  await expect(page.getByText('Cette liste n’est plus partagée avec vous.')).toBeVisible();
  await page.goto('plan?tab=lists');
  await expect(page.getByRole('button', { name: 'Nouvelle liste' })).toBeVisible();
  await expect(page.getByTestId('shared-lists')).toHaveCount(0);
});

test('quick add opens her own groceries list, or the one shared with her when hers is unused', async ({ page }) => {
  await member(page, {}, [{ id: 'seed-x', name: 'Courses', kind: 'groceries', createdAt: 1, updatedAt: 1, order: 1 }]);
  await page.goto('plan?tab=lists');
  await expect(page.getByTestId('shared-lists')).toBeVisible();
  await page.goto('lists?add=1');
  await expect(page.getByTestId('shared-owner')).toHaveText('Liste de Lucas');
  await expect(page.getByRole('textbox', { name: 'Ajouter un article' })).toBeFocused();
});
