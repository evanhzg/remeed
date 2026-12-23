import { expect, type Page, test } from '@playwright/test';
import { AGREED, CONSENT_STATE, UNANSWERED } from './agreed';

// Messages that never get lost, "Tout va bien ?" and silent phones, signed in against a pretend
// Supabase (helpers as in chat.e2e.ts). A is on this phone; Ana (B) and Paul (C) are in the circle.

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = (id: string) => ({
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.x`,
  token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r',
  user: { id, aud: 'authenticated', role: 'authenticated', email: 'a@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
});

type Row = { id: string; kind: string; person_id: string; other_id: string; state: string | null; note: string | null; asked_at: string; arrived_at: string | null; answered_at: string | null };
type Msg = Record<string, unknown> & { id: string; body: string; author_id: string };
type Srv = {
  messages: Msg[]; checkins: Row[]; silent: string[]; unreached: string[]; stuck: boolean; helpers: string[]; calls: string[]; agreed: boolean; old: boolean;
  /** What becomes of the next messages sent: the answer is lost, or they are refused. */
  post: ('down' | 'lost' | 'refused')[]; posts: number;
};
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const row = (n: number, p: Partial<Row>): Row => ({ id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`, kind: 'ask', person_id: A, other_id: B, state: null, note: null, asked_at: ago(2), arrived_at: null, answered_at: null, ...p });

async function start(page: Page, opts: Partial<Srv> = {}, theme = 'light'): Promise<Srv> {
  const s: Srv = { messages: [], checkins: [], silent: [], unreached: [], stuck: false, helpers: [], calls: [], agreed: true, old: false, post: [], posts: 0, ...opts };
  await page.addInitScript(
    ([key, v, a, look]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key, v);
      localStorage.setItem('remeed-theme', look);
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2 }, version: 0 }));
      localStorage.setItem('remeed-sync', JSON.stringify({ userId: a, cursor: null, known: {}, v: 4 }));
    },
    [SESSION_KEY, JSON.stringify(session(A)), A, theme] as const,
  );
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });
    const me = JSON.parse(Buffer.from((req.headers().authorization ?? '..').split('.')[1] ?? '', 'base64url').toString() || '{}').sub as string;
    const at = url.pathname.replace('/rest/v1/', '');
    if (url.pathname === CONSENT_STATE) return json(s.agreed ? AGREED : UNANSWERED);
    if (at === 'messages' && req.method() === 'GET') return json(s.messages);
    if (at === 'messages' && req.method() === 'POST') {
      s.posts++;
      const how = s.post.shift();
      const m = req.postDataJSON() as Msg;
      if (how === 'down') return route.abort('connectionfailed');
      if (how === 'refused') return json({ code: '42501', message: 'new row violates row-level security policy' }, 403);
      if (s.old && m.id) return json({ code: '42501', message: 'permission denied for table messages' }, 403);
      if (s.messages.some((x) => x.id === m.id)) return json({ code: '23505', message: 'duplicate key' }, 409);
      s.messages.push({ remind_at: null, photo: false, pinned: false, important: false, edited_at: null, created_at: new Date().toISOString(), ...m, id: m.id ?? crypto.randomUUID(), author_id: me });
      if (how === 'lost') return route.abort('connectionreset');
      return json([], 201);
    }
    if (at === 'shares') {
      const all = [{ owner_id: A, member_id: B, scopes: ['reminders'] }, { owner_id: C, member_id: A, scopes: ['reminders'] }].map((x) => ({ ...x, role: 'viewer', notify: [], created_at: '2026-12-01T00:00:00Z' }));
      const q = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, '');
      return json(all.filter((x) => (!q('owner_id') || x.owner_id === q('owner_id')) && (!q('member_id') || x.member_id === q('member_id'))));
    }
    if (at === 'profiles') return json([{ user_id: B, name: 'Ana' }, { user_id: C, name: 'Paul' }]);
    if (s.old && (/^checkin/.test(at) || /^rpc\/(checkin|circle_silent)/.test(at))) return json({ code: at.startsWith('rpc') ? 'PGRST202' : 'PGRST205', message: 'unknown' }, 404);
    if (at === 'checkins') return json(s.checkins);
    if (at === 'checkin_helpers') {
      if (req.method() === 'POST') s.helpers.push(req.postDataJSON().member_id);
      return json(s.helpers.map((member_id) => ({ member_id })), req.method() === 'POST' ? 201 : 200);
    }
    if (at === 'rpc/checkin_unreached') return json(s.unreached);
    if (at === 'rpc/checkin_answer' && s.stuck) return;
    if (at === 'rpc/circle_silent') return json(s.silent);
    if (at.startsWith('rpc/checkin_')) {
      s.calls.push(at.slice(4));
      const p = (req.postDataJSON() ?? {}) as Record<string, string>;
      if (at === 'rpc/checkin_ask') {
        s.checkins.unshift(row(50 + s.checkins.length, { person_id: p.p_person, other_id: A, asked_at: ago(0) }));
        return json(s.checkins[0].id);
      }
      if (at === 'rpc/checkin_answer') {
        const c = s.checkins.find((x) => x.id === p.p_id)!;
        Object.assign(c, { state: p.p_state, note: p.p_note, answered_at: ago(0) });
        return json('ok');
      }
      if (at === 'rpc/checkin_tell') return json(p.p_to.length);
      return json(null);
    }
    return json([], req.method() === 'GET' ? 200 : 201);
  });
  return s;
}

const thread = (page: Page) => page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}&title=Pharmacie`);
const field = (page: Page) => page.getByRole('textbox', { name: 'Message', exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const say = async (page: Page, text: string) => {
  await field(page).fill(text);
  await button(page, 'Envoyer').click();
};

test('offline, messages stay on screen and on the device, then leave by themselves in order', async ({ page }) => {
  const s = await start(page, { post: ['down'] });
  await thread(page);
  await say(page, 'Premier');
  await expect(field(page)).toHaveValue('');
  await expect(page.getByTestId('outgoing')).toContainText('En cours d’envoi');
  await say(page, 'Deuxième');
  await expect(page.getByTestId('outgoing')).toHaveCount(2);
  expect(s.messages).toHaveLength(0);
  // The app is closed and opened again: they were kept, and go.
  await page.reload();
  await expect(page.getByTestId('message')).toHaveCount(2);
  await expect(page.getByTestId('outgoing')).toHaveCount(0);
  expect(s.messages.map((m) => m.body)).toEqual(['Premier', 'Deuxième']);
});

test('an answer that got lost: sent again, posted once', async ({ page }) => {
  const s = await start(page, { post: ['lost'] });
  await thread(page);
  await say(page, 'Une seule fois');
  await expect.poll(() => s.posts).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => s.posts).toBe(2);
  await expect(page.getByTestId('outgoing')).toHaveCount(0);
  await expect(page.getByTestId('message')).toHaveCount(1);
  expect(s.messages).toHaveLength(1);
});

for (const theme of ['light', 'dark']) {
  test(`refused: says why, on Today too; try again or delete (${theme})`, async ({ page }) => {
    const s = await start(page, { post: ['refused', 'refused'] }, theme);
    await thread(page);
    await say(page, 'Refusé');
    const card = page.getByTestId('outgoing');
    await expect(card).toContainText("Pas envoyé. Cette discussion n’est plus partagée avec vous.");
    await page.screenshot({ path: `test-results/outbox-${theme}-${test.info().project.name}.png` });
    await page.goto('./');
    await expect(page.getByTestId('outbox-notice')).toContainText('Un message n’est pas parti');
    await page.getByTestId('outbox-notice').getByRole('button', { name: 'Voir' }).click();
    await card.getByRole('button', { name: 'Réessayer' }).click();
    await expect.poll(() => s.posts).toBe(2);
    await expect(card).toContainText('Pas envoyé');
    await card.getByRole('button', { name: 'Supprimer' }).click();
    await expect(card).toHaveCount(0);
    expect(s.messages).toHaveLength(0);
  });
}

test('another account on this phone neither sees nor sends them', async ({ page }) => {
  const s = await start(page, { post: ['down'] });
  await thread(page);
  await say(page, 'De la première personne');
  await expect(page.getByTestId('outgoing')).toHaveCount(1);
  await page.evaluate(([key, v]) => localStorage.setItem(key, v), [SESSION_KEY, JSON.stringify(session(B))] as const);
  await page.reload();
  await expect(field(page)).toBeVisible();
  await say(page, 'De la seconde');
  await expect(page.getByTestId('message')).toHaveCount(1);
  await expect(page.getByTestId('outgoing')).toHaveCount(0);
  expect(s.messages).toMatchObject([{ body: 'De la seconde', author_id: B }]);
});

test('a database without the migration: messages leave as before, and nothing else shows', async ({ page }) => {
  const s = await start(page, { old: true });
  await thread(page);
  await say(page, 'Comme avant');
  await expect(page.getByTestId('message')).toHaveCount(1);
  await expect(page.getByTestId('outgoing')).toHaveCount(0);
  expect(s.messages).toHaveLength(1);
  await page.goto('circle');
  await expect(page.getByTestId('circle-person').first()).toBeVisible();
  await expect(button(page, 'Tout va bien ?')).toHaveCount(0);
});

for (const theme of ['light', 'dark']) {
  test(`a question on Today: one tap to say all is well (${theme})`, async ({ page }) => {
    const s = await start(page, { checkins: [row(1, {})] }, theme);
    await page.goto('./');
    const q = page.getByTestId('checkin-question');
    await expect(q).toContainText('Ana demande si tout va bien');
    // The numbers are there before anything is answered.
    await expect(q.getByRole('button', { name: 'Appeler le 15' })).toBeVisible();
    await expect(q.getByRole('button', { name: 'Appeler le 112' })).toBeVisible();
    await expect.poll(() => s.calls).toContain('checkin_arrived');
    await page.screenshot({ path: `test-results/question-${theme}-${test.info().project.name}.png` });
    await q.getByRole('button', { name: 'Oui, tout va bien' }).click();
    await expect(q).toHaveCount(0);
    expect(s.checkins[0].state).toBe('ok');
  });
}

test('"J’ai besoin d’aide" with a word: sent, then the numbers and who was told', async ({ page }) => {
  const s = await start(page, { checkins: [row(1, {})] });
  await page.goto('./');
  const q = page.getByTestId('checkin-question');
  await q.getByRole('textbox').fill('Je suis tombé');
  await q.getByRole('button', { name: 'J’ai besoin d’aide' }).click();
  const calling = page.getByTestId('checkin-calling');
  await expect(calling).toContainText('Votre appel à l’aide a été envoyé à Ana. Cela ne veut pas dire qu’on l’a vu.');
  await expect(page.getByTestId('checkin-unreached')).toHaveCount(0);
  await expect(calling.getByRole('button', { name: 'Appeler le 112' })).toBeVisible();
  expect(s.checkins[0]).toMatchObject({ state: 'help', note: 'Je suis tombé' });
  await calling.getByRole('button', { name: 'Ça va mieux : le dire' }).click();
  await expect.poll(() => s.calls).toContain('checkin_tell');
});

test('without consent to online storage: agree or call, and nothing is sent', async ({ page }) => {
  const s = await start(page, { agreed: false, checkins: [row(1, {})] });
  await page.goto('allwell');
  const q = page.getByTestId('checkin-question');
  await expect(q.getByTestId('consent-first')).toContainText('ou plutôt appeler');
  await expect(q.getByRole('button', { name: 'Oui, tout va bien' })).toHaveCount(0);
  await expect(q.getByRole('button', { name: 'Appeler le 112' })).toBeVisible();
  expect(s.calls).not.toContain('checkin_answer');
});

for (const theme of ['light', 'dark']) {
  test(`asking: sent, arrived only when known, then no answer yet and a number to call (${theme})`, async ({ page }) => {
    const s = await start(page, {}, theme);
    await page.goto('allwell');
    const paul = page.getByTestId('ask-ok').filter({ hasText: 'Paul' });
    await paul.getByRole('button', { name: 'Demander à Paul : tout va bien ?' }).click();
    await expect(paul.getByTestId('checkin-stand')).toContainText('Envoyée à');
    // One open question at a time.
    await expect(paul.getByRole('button', { name: /^Demander/ })).toHaveCount(0);
    s.checkins[0].arrived_at = ago(0);
    await page.reload();
    await expect(paul.getByTestId('checkin-stand')).toContainText('Arrivée sur son téléphone');
    s.checkins[0].asked_at = ago(16);
    await page.reload();
    await expect(paul.getByTestId('checkin-stand')).toContainText('Pas encore de réponse');
    await paul.getByRole('button', { name: /Ajouter son numéro/ }).click();
    await paul.getByRole('textbox').fill('06 00 00 00 01');
    await paul.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(paul.getByRole('button', { name: 'Appeler Paul' })).toBeVisible();
    // The number stays here.
    expect(s.calls.join()).not.toContain('06');
    await page.screenshot({ path: `test-results/allwell-${theme}-${test.info().project.name}.png`, fullPage: true });
  });
}

test('someone needs help: on Today, with who to call; choosing who hears mine', async ({ page }) => {
  const s = await start(page, { checkins: [row(1, { kind: 'tell', person_id: C, other_id: A, state: 'help', note: 'Chute', answered_at: ago(1) })] });
  await page.goto('./');
  await expect(page.getByTestId('checkin-help')).toContainText('Paul a besoin d’aide');
  await expect(page.getByTestId('checkin-help')).toContainText('Chute');
  await page.goto('allwell');
  const helpers = page.getByTestId('checkin-helpers');
  // Only people I share with.
  await expect(helpers.getByText('Paul')).toHaveCount(0);
  await helpers.getByText('Ana').click();
  await expect.poll(() => s.helpers).toEqual([B]);
});

test('a silent phone: said to the person first, and in their space, without any detail', async ({ page }) => {
  await start(page, { silent: [A, C] });
  await page.goto('./');
  await expect(page.getByTestId('silent-me')).toContainText('Vos rappels ne peuvent pas sonner');
  await page.goto(`circle/${C}`);
  await expect(page.getByTestId('silent-phone')).toContainText('Aucun appareil de Paul ne peut recevoir de notifications');
  await page.goto(`circle/person?id=${C}`);
  await expect(page.getByTestId('silent-phone')).toContainText('Aucun appareil de Paul ne peut recevoir de notifications');
  await expect(page.getByTestId('ask-ok')).toBeVisible();
  await page.screenshot({ path: `test-results/person-${test.info().project.name}.png` });
});

for (const theme of ['light', 'dark']) {
  test(`a call for help: the numbers first, who it went to, and who can’t be notified (${theme})`, async ({ page }) => {
    const help = { state: 'help', answered_at: ago(1) };
    await start(page, { checkins: [row(1, help), row(2, { ...help, kind: 'tell', other_id: C })], unreached: [C] }, theme);
    await page.goto('allwell');
    const calling = page.getByTestId('checkin-calling');
    await expect(calling).toContainText('envoyé à Ana et Paul');
    await expect(page.getByTestId('checkin-unreached')).toHaveText('Aucune notification ne peut arriver chez Paul en ce moment : appelez.');
    const y = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!.y;
    expect(await y(calling.getByRole('button', { name: 'Appeler le 15' }))).toBeLessThan(await y(calling.getByText(/envoyé à/)));
    await page.screenshot({ path: `test-results/calling-${theme}-${test.info().project.name}.png` });
  });
}

test('opened by the notification while the network hangs: the numbers at once, then "we don’t know", then sent when it is', async ({ page }) => {
  const s = await start(page, { checkins: [row(1, {})] });
  await page.goto('allwell?sending=1');
  const sending = page.getByTestId('checkin-sending');
  await expect(sending.getByRole('button', { name: 'Appeler le 15' })).toBeVisible();
  await expect(sending).toContainText('en train de partir');
  await expect(sending).toContainText('Nous ne savons pas si votre appel à l’aide est parti', { timeout: 8000 });
  // It can be sent again from here.
  await expect(page.getByTestId('checkin-question').getByRole('button', { name: 'J’ai besoin d’aide' })).toBeVisible();
  await page.screenshot({ path: `test-results/unsure-${test.info().project.name}.png` });
  // The first one arrives late.
  Object.assign(s.checkins[0], { state: 'help', answered_at: ago(0) });
  await expect(page.getByTestId('checkin-calling')).toContainText('envoyé à Ana');
  await expect(sending).toHaveCount(0);
  await expect(page.getByTestId('checkin-question')).toHaveCount(0);
});

test('opened by the notification without any network: the numbers, and never "sent"', async ({ page }) => {
  await start(page);
  await page.route(/supabase\.co/, (r) => r.abort('connectionfailed'));
  await page.goto('allwell?sending=1');
  const sending = page.getByTestId('checkin-sending');
  await expect(sending.getByRole('button', { name: 'Appeler le 112' })).toBeVisible();
  await expect(sending).toContainText('Nous ne savons pas', { timeout: 8000 });
  await expect(page.getByTestId('checkin-calling')).toHaveCount(0);
});

test('asking for help in the app while the network hangs: said in time, with the numbers beside', async ({ page }) => {
  await start(page, { checkins: [row(1, {})], stuck: true });
  await page.goto('allwell');
  const q = page.getByTestId('checkin-question');
  await q.getByRole('button', { name: 'J’ai besoin d’aide' }).click();
  await expect(q.getByRole('button', { name: 'Appeler le 112' })).toBeVisible();
  await expect(q).toContainText('Nous ne savons pas si votre appel à l’aide est parti', { timeout: 14_000 });
  await expect(q.getByRole('button', { name: 'J’ai besoin d’aide' })).toBeEnabled();
});

test('a phone not updated since 2022: messages leave, and a call for help too', async ({ page }) => {
  await page.addInitScript(() => delete (AbortSignal as { timeout?: unknown }).timeout);
  const s = await start(page, { checkins: [row(1, {})] });
  await thread(page);
  await say(page, 'Bien partie');
  await expect(page.getByTestId('message')).toHaveCount(1);
  await expect(page.getByTestId('outgoing')).toHaveCount(0);
  await page.goto('allwell');
  await page.getByTestId('checkin-question').getByRole('button', { name: 'J’ai besoin d’aide' }).click();
  await expect(page.getByTestId('checkin-calling')).toContainText('a été envoyé à Ana');
  // Said on the page it was asked from, not on a second one over it.
  await expect(page.getByTestId('checkin-calling')).toHaveCount(1);
  expect(s.checkins[0]).toMatchObject({ state: 'help' });
});
