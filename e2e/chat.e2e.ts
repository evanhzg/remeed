import { expect, type Page, test } from '@playwright/test';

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

type Msg = { id: string; owner_id: string; thread: string; author_id: string; body: string; remind_at: null; created_at: string; photo: boolean };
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
    if (url.pathname === '/rest/v1/messages' && req.method() === 'GET') return json(messages);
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
  return { marks };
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
  const many = Array.from({ length: 30 }, (_, i) => msg(i + 1, `Message numéro ${i + 1}, un peu long pour remplir l'écran.`));
  await server(page, many);
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}&title=Pharmacie`);
  const field = page.getByRole('textbox', { name: 'Message', exact: true });
  await expect(field).toBeInViewport();
  await expect(page.getByTestId('message').last()).toBeInViewport();
  // Not hidden behind the pinned field either.
  const [last, dock] = await Promise.all([page.getByTestId('message').last().boundingBox(), page.getByTestId('chat-dock').boundingBox()]);
  expect(last!.y + last!.height).toBeLessThanOrEqual(dock!.y);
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

  // On the shopping list, kept on the device.
  const kept = await page.evaluate(() => localStorage.getItem('remeed-lists') ?? '');
  const st = JSON.parse(kept).state as { lists: { id: string; kind: string }[]; entries: { listId: string; text: string }[] };
  const entry = st.entries.find((e) => /lait demi-écrémé/i.test(e.text));
  expect(st.lists.find((l) => l.id === entry?.listId)?.kind).toBe('groceries');
});
