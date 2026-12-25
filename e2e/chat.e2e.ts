import { expect, type Page, test } from '@playwright/test';
import { AGREED, CONSENT_STATE } from './agreed';

// The chat screen, signed in against a pretend Supabase (like photos.e2e.ts): the field pinned
// below, its icons, and "/" suggestions added to a list or refused.

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: A, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id: A, aud: 'authenticated', role: 'authenticated', email: 'a@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
};

type Msg = {
  id: string;
  owner_id: string;
  thread: string;
  author_id: string;
  body: string;
  remind_at: string | null;
  created_at: string;
  photo: boolean;
  edited_at?: string | null;
  pinned?: boolean;
  important?: boolean;
};
type Mark = { message_id: string; tag: string; state: string; by_id: string; owner_id: string };

async function server(page: Page, messages: Msg[]) {
  const marks: Mark[] = [];
  const follows: string[] = [];
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    const q = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, '');
    if (url.pathname === CONSENT_STATE) return json(AGREED);
    if (url.pathname === '/rest/v1/messages' && req.method() === 'GET') return json(messages);
    if (url.pathname === '/rest/v1/messages' && req.method() === 'PATCH') {
      const m = messages.find((x) => x.id === q('id'));
      const patch = req.postDataJSON();
      if (m) Object.assign(m, patch, 'body' in patch ? { edited_at: new Date().toISOString() } : {});
      return json([], 204);
    }
    if (url.pathname === '/rest/v1/messages' && req.method() === 'DELETE') {
      const i = messages.findIndex((x) => x.id === q('id'));
      if (i >= 0) messages.splice(i, 1);
      return json([], 204);
    }
    if (url.pathname === '/rest/v1/rpc/message_flag') {
      const { p_id, p_pinned, p_important } = req.postDataJSON();
      const m = messages.find((x) => x.id === p_id);
      if (m && p_pinned !== null) m.pinned = p_pinned;
      if (m && p_important !== null) m.important = p_important;
      return json(null);
    }
    if (url.pathname === '/rest/v1/message_marks') {
      if (req.method() === 'GET') return json(marks);
      if (req.method() === 'POST') {
        marks.push(req.postDataJSON());
        return json([], 201);
      }
      if (req.method() === 'DELETE') {
        const i = marks.findIndex((m) => m.message_id === q('message_id') && m.tag === q('tag'));
        if (i >= 0) marks.splice(i, 1);
        return json([], 204);
      }
    }
    if (url.pathname === '/rest/v1/thread_follows') {
      if (req.method() === 'GET') return json(follows.map((thread) => ({ thread })));
      if (req.method() === 'POST') follows.push('x');
      if (req.method() === 'DELETE') follows.length = 0;
      return json([], 201);
    }
    if (url.pathname === '/rest/v1/profiles') return json([{ user_id: B, name: 'Ana' }]);
    return json([], req.method() === 'GET' ? 200 : 201);
  });
  return { marks, messages };
}

async function signedIn(page: Page) {
  await page.addInitScript(
    ([key, s, a]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key, s);
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2 }, version: 0 }));
      localStorage.setItem('remeed-sync', JSON.stringify({ userId: a, cursor: null, known: {}, v: 4 }));
    },
    [SESSION_KEY, JSON.stringify(session), A] as const,
  );
}

const msg = (i: number, body: string, author = B): Msg => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  owner_id: A,
  thread: 'reminder:r1',
  author_id: author,
  body,
  remind_at: null,
  created_at: new Date(Date.UTC(2026, 11, 18, 8, i)).toISOString(),
  photo: false,
});

test('the field and its icons stay in view, the newest message too', async ({ page }) => {
  await signedIn(page);
  const many = Array.from({ length: 30 }, (_, i) => msg(i + 1, `Message numéro ${i + 1}, un peu long pour remplir l’écran.`));
  await server(page, many);
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}&title=Pharmacie`);
  const field = page.getByRole('textbox', { name: 'Message', exact: true });
  await expect(field).toBeInViewport();
  await expect(page.getByTestId('message').last()).toBeInViewport();
  // Not hidden behind the pinned field either.
  await expect(async () => {
    const [last, dock] = await Promise.all([page.getByTestId('message').last().boundingBox(), page.getByTestId('chat-dock').boundingBox()]);
    expect(last!.y + last!.height).toBeLessThanOrEqual(dock!.y);
  }).toPass({ timeout: 10_000 });
  // Notifications and the reminder are icons just above the field.
  const follow = page.getByTestId('follow');
  await expect(follow).toHaveAttribute('aria-checked', 'false');
  await follow.click();
  await expect(follow).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('remind-next')).toBeInViewport();
  const [f, bell] = await Promise.all([field.boundingBox(), follow.boundingBox()]);
  expect(bell!.y).toBeLessThan(f!.y);
  // Scrolling up leaves the field where it is.
  await page.getByTestId('message').first().scrollIntoViewIfNeeded();
  await expect(field).toBeInViewport();
});

test('a "/" suggestion is added to the shopping list, another refused, and the refusal undone', async ({ page }) => {
  await signedIn(page);
  const { marks } = await server(page, [msg(1, 'Il manque /lait demi-écrémé/ et /pain, merci')]);
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}`);
  const chips = page.getByTestId('suggestion');
  await expect(chips).toHaveText(['+ lait demi-écrémé', '+ pain']);

  await chips.first().click();
  const bubbles = page.getByTestId('suggest-bubbles');
  await expect(bubbles.getByRole('button', { name: 'Ajouter lait demi-écrémé' })).toBeVisible();
  await bubbles.getByRole('button', { name: 'Ajouter lait demi-écrémé' }).click();
  await expect(page.getByText(/lait demi-écrémé ajouté à /)).toBeVisible();
  await expect(chips.first()).toHaveText('✓ lait demi-écrémé');
  expect(marks).toMatchObject([{ tag: 'lait demi-écrémé', state: 'added', owner_id: A, by_id: A }]);

  await chips.last().click();
  await page.getByTestId('suggest-bubbles').getByRole('button', { name: 'Refuser' }).click();
  await expect(chips.last()).toHaveText('pain');
  expect(marks.map((m) => m.state)).toEqual(['added', 'refused']);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(chips.last()).toHaveText('+ pain');
  expect(marks.map((m) => m.tag)).toEqual(['lait demi-écrémé']);

  // The confirmation is a bubble: a tap changes what was added.
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}`);
  await expect(chips.first()).toHaveText('✓ lait demi-écrémé');

  // On the shopping list, kept on the device.
  const kept = await page.evaluate(() => localStorage.getItem('remeed-lists') ?? '');
  const st = JSON.parse(kept).state as { lists: { id: string; kind: string }[]; entries: { listId: string; text: string }[] };
  const entry = st.entries.find((e) => /lait demi-écrémé/i.test(e.text));
  expect(st.lists.find((l) => l.id === entry?.listId)?.kind).toBe('groceries');
});

test('the confirmation bubble opens the added entry to change it', async ({ page }) => {
  await signedIn(page);
  await server(page, [msg(1, 'Prends du /tabac à rouler/ stp')]);
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}`);
  await page.getByTestId('suggestion').tap();
  await page.getByTestId('suggest-bubbles').getByRole('button', { name: /^Ajouter/ }).tap();
  const bubble = page.getByTestId('done-bubble');
  await expect(bubble).toContainText('ajouté');
  // It leaves after 7 s: on a slow machine, waiting for its animation to end can take that long.
  await bubble.getByRole('button', { name: /Modifier/ }).tap({ force: true });
  const sheet = page.getByTestId('edit-added');
  await sheet.getByRole('textbox', { name: 'Marque', exact: true }).fill('Fleur du Pays');
  await sheet.getByRole('textbox', { name: 'Type', exact: true }).fill('paquet de 40 g');
  await sheet.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(sheet).toBeHidden();
  await expect(bubble).toBeHidden();
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-lists') ?? '{}').state);
  // Added with a capital, then changed.
  expect(st.entries.find((e: { text: string }) => e.text === 'Tabac à rouler')).toMatchObject({ brand: 'Fleur du Pays', variant: 'paquet de 40 g' });
});

test('hold a message: edit it, pin it, mark it important, delete it; pinned ones from the header', async ({ page }) => {
  await signedIn(page);
  const { messages } = await server(page, [msg(1, 'Rendez-vous mardi', A), msg(2, 'Pense au pain')]);
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}`);
  const cards = page.getByTestId('message');
  const mine = cards.first();
  // No trash can on the card, the reminder is an icon at its top.
  await expect(mine.getByRole('button', { name: 'Supprimer' })).toHaveCount(0);
  await expect(mine.getByTestId('message-remind')).toBeVisible();

  const hold = async (card: typeof mine) => {
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
  };
  const menu = page.getByTestId('message-menu');

  await hold(mine);
  await menu.getByRole('button', { name: 'Modifier' }).tap();
  const field = page.getByRole('textbox', { name: 'Message', exact: true });
  await expect(field).toHaveValue('Rendez-vous mardi');
  await field.fill('Rendez-vous mercredi');
  await page.getByRole('button', { name: 'Enregistrer la modification' }).tap();
  await expect(mine).toContainText('Rendez-vous mercredi');
  await expect(mine.getByTestId('edited')).toBeVisible();

  // Someone else's message: pin and important, no edit or delete.
  const theirs = cards.last();
  await hold(theirs);
  await expect(menu.getByRole('button', { name: 'Modifier' })).toHaveCount(0);
  await expect(menu.getByRole('button', { name: 'Supprimer' })).toHaveCount(0);
  await menu.getByRole('button', { name: 'Épingler' }).tap();
  await expect(theirs.getByTestId('pinned')).toBeVisible();
  await hold(theirs);
  await expect(menu.getByRole('button', { name: 'Désépingler' })).toBeVisible();
  await menu.getByRole('button', { name: 'Important' }).tap();
  await expect.poll(() => messages[1].important).toBe(true);
  const bg = await theirs.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).not.toBe(await mine.evaluate((el) => getComputedStyle(el).backgroundColor));

  await page.getByRole('button', { name: '1 message épinglé' }).tap();
  await expect(page.getByTestId('pinned-list')).toContainText('Pense au pain');
  await page.getByTestId('pinned-list').getByRole('button', { name: /Pense au pain/ }).tap();
  await expect(page.getByTestId('pinned-list')).toBeHidden();

  // Delete from the menu.
  await hold(mine);
  await menu.getByRole('button', { name: 'Supprimer' }).tap();
  await expect(cards).toHaveCount(1);
  expect(messages.map((m) => m.body)).toEqual(['Pense au pain']);
});

test('an own message swiped left shows Supprimer', async ({ page }) => {
  await signedIn(page);
  const { messages } = await server(page, [msg(1, 'À effacer', A)]);
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}`);
  const card = page.getByTestId('message').first();
  const box = (await card.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 20, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width - 20 - i * 18, y);
  await page.mouse.up();
  // As tall as the card.
  const del = page.getByTestId('swipe-delete');
  await expect(del).toBeVisible();
  const [d, k] = await Promise.all([del.boundingBox(), card.boundingBox()]);
  expect(Math.abs(d!.height - k!.height)).toBeLessThanOrEqual(2);
  expect(Math.abs(d!.y - k!.y)).toBeLessThanOrEqual(2);
  await del.tap();
  await expect(page.getByTestId('message')).toHaveCount(0);
  expect(messages).toHaveLength(0);
});
