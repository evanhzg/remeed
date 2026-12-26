import { expect, type Page, test } from '@playwright/test';
import { AGREED, CONSENT_STATE } from './agreed';

// The circle's home, a person's page and the three steps of an invitation, signed in
// against a pretend Supabase (helpers as in account.e2e.ts).

const ME = '00000000-0000-4000-8000-00000000000b';
const SAM = '00000000-0000-4000-8000-00000000000a';
const CODE = 'Ab3_-'.repeat(6) + 'xy';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const radio = (page: Page, name: RegExp) => page.getByRole('radio', { name });

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = (id: string) => ({
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id, aud: 'authenticated', role: 'authenticated', email: 'camille@test.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
});

type Share = { owner_id: string; member_id: string; role: string; scopes: string[]; notify: string[]; created_at: string };
type Invite = { code_hash: string; role: string; scopes: string[]; expires_at: string; created_at: string; nickname?: string | null; relation?: string | null; label?: string | null };
type Options = { shares?: Partial<Share>[]; invites?: Invite[]; relations?: 'missing' | object[]; messages?: object[] };

const long = '2026-01-10T00:00:00Z';
/** Sam sees my reminders, stock and lists; I see Sam's reminders. */
const both: Partial<Share>[] = [
  { owner_id: ME, member_id: SAM, role: 'editor', scopes: ['reminders', 'stock', 'lists'] },
  { owner_id: SAM, member_id: ME, role: 'viewer', scopes: ['reminders'] },
];

async function server(page: Page, { shares = [], invites = [], relations = [], messages = [] }: Options = {}) {
  const state = {
    down: false,
    shares: shares.map((s) => ({ owner_id: ME, member_id: SAM, role: 'viewer', scopes: ['reminders'], notify: [] as string[], created_at: long, ...s })) as Share[],
    invites: [...invites],
    relations: (relations === 'missing' ? [] : [...relations]) as Record<string, unknown>[],
    writes: [] as { method: string; path: string; search: string; body: unknown }[],
  };
  await page.addInitScript(
    ([key, s, o]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key, s);
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2 }, version: 0 }));
      localStorage.setItem('remeed-sync', JSON.stringify({ userId: o, cursor: null, known: {}, v: 4 }));
      localStorage.setItem('remeed-care', JSON.stringify({ state: { care: { conditions: ['diabetes'], measures: [], custom: [] }, tracks: [] }, version: 0 }));
    },
    [SESSION_KEY, JSON.stringify(session(ME)), ME] as const,
  );
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    if (state.down) return route.abort();
    const path = url.pathname.replace(/^\/(rest|functions)\/v1\//, '');
    const q = (name: string) => url.searchParams.get(name)?.replace(/^eq\./, '');
    const body = req.postData() ? req.postDataJSON() : null;
    if (url.pathname === CONSENT_STATE) return json(AGREED);
    // Only what the circle itself writes (the app also syncs in the background).
    if (req.method() !== 'GET' && ['circle', 'shares', 'invites', 'circle_relations'].includes(path)) state.writes.push({ method: req.method(), path, search: url.search, body });
    if (path === 'circle') {
      const expires_at = new Date(Date.now() + 7 * 86_400_000 - 60_000).toISOString();
      const { role, scopes } = body as { role: string; scopes: string[] };
      state.invites.unshift({ code_hash: 'c'.repeat(64), role, scopes, expires_at, created_at: new Date().toISOString() });
      return json({ code: CODE, expires_at });
    }
    if (path === 'shares') {
      const mine = state.shares.filter((s) => (!q('owner_id') || s.owner_id === q('owner_id')) && (!q('member_id') || s.member_id === q('member_id')));
      if (req.method() === 'PATCH') mine.forEach((s) => Object.assign(s, body));
      if (req.method() === 'DELETE') state.shares = state.shares.filter((s) => !mine.includes(s));
      return req.method() === 'GET' ? json(mine) : route.fulfill({ status: 204, headers });
    }
    if (path === 'invites') {
      if (req.method() === 'PATCH') state.invites.filter((i) => i.expires_at === q('expires_at')).forEach((i) => Object.assign(i, body));
      if (req.method() === 'DELETE') state.invites = state.invites.filter((i) => i.code_hash !== q('code_hash'));
      return req.method() === 'GET' ? json(state.invites) : route.fulfill({ status: 204, headers });
    }
    if (path === 'circle_relations') {
      if (relations === 'missing') return json({ code: 'PGRST205', message: 'no such table' }, 404);
      if (req.method() === 'POST') state.relations = [...state.relations.filter((r) => r.other_id !== (body as { other_id: string }).other_id), body as Record<string, unknown>];
      return req.method() === 'GET' ? json(state.relations) : route.fulfill({ status: 201, headers });
    }
    if (path === 'profiles') return json([{ user_id: ME, name: 'Camille', color: null }, { user_id: SAM, name: 'Sam', color: null }]);
    if (path === 'messages') return json(messages);
    if (req.method() === 'GET') return json([]);
    return json([], 201);
  });
  return state;
}

test('inviting in three steps, each showing what the other person will see', async ({ page }) => {
  const s = await server(page);
  await page.goto('circle');
  await expect(page.getByTestId('circle-empty')).toBeVisible();
  await button(page, 'Ajouter quelqu’un').tap();

  await expect(page.getByTestId('step')).toHaveText('Étape 1 sur 3 · Qui');
  await expect(button(page, 'Continuer')).toBeDisabled();
  await field(page, 'Son nom, pour vous').fill('Léa');
  await button(page, 'Infirmier·ère').tap();
  await expect(page.getByTestId('they-read')).toContainText('Camille vous invite dans son cercle.');
  await button(page, 'Continuer').tap();

  await expect(page.getByTestId('step')).toContainText('Étape 2 sur 3');
  // The relation suggests; nothing is chosen for me.
  await expect(radio(page, /^Santé\. Proposé/)).not.toBeChecked();
  await expect(button(page, 'Continuer')).toBeDisabled();
  await radio(page, /^Santé/).tap();
  const preview = page.getByTestId('preview');
  await expect(preview).toContainText('Léa verradiabète, rappels et rendez-vous');
  await expect(preview).toContainText('Seulement regarder.');
  await expect(preview).toContainText('Léa ne verra passtock, listes, objectifs partagés, vos réglages');
  await radio(page, /^Aide au quotidien/).tap();
  await expect(preview).toContainText('ajouter et cocher : rappels et rendez-vous, stock, listes. Et discuter');
  await radio(page, /^Santé/).tap();
  await button(page, 'Continuer').tap();

  await expect(page.getByTestId('they-read')).toContainText('• Diabète (glycémie, insuline)');
  await expect(page.getByTestId('they-read')).toContainText('En lecture seule.');
  expect(s.writes).toEqual([]);
  await button(page, 'Créer le lien').tap();
  await expect(page.getByTestId('invite-link')).toContainText(`/join?code=${CODE}`);
  await expect(page.getByTestId('qr')).toBeVisible();
  await expect.poll(() => s.writes.find((w) => w.path === 'circle')?.body).toEqual({ action: 'invite.create', role: 'viewer', scopes: ['diabetes', 'reminders'] });
  await expect.poll(() => s.writes.find((w) => w.path === 'invites' && w.method === 'PATCH')?.body).toEqual({ nickname: 'Léa', relation: 'nurse', label: null });
  await button(page, 'Terminé').tap();

  const invite = page.getByTestId('circle-invite');
  await expect(invite).toContainText('Léa');
  await expect(invite).toContainText('Santé · valable encore 7 jours');
  await expect(invite.getByRole('button', { name: 'Renvoyer l’invitation de Léa' })).toBeVisible();
  // Done: the next one starts from nothing.
  await button(page, 'Ajouter quelqu’un').tap();
  await expect(field(page, 'Son nom, pour vous')).toHaveValue('');
  await page.goBack();

  page.once('dialog', (d) => void d.accept());
  await invite.getByRole('button', { name: 'Annuler l’invitation de Léa' }).tap();
  await expect(invite).toHaveCount(0);
});

test('an invitation left halfway is found again, then can be started over', async ({ page }) => {
  const s = await server(page);
  await page.goto('circle/invite');
  await field(page, 'Son nom, pour vous').fill('Mamie');
  await button(page, 'Un autre mot').tap();
  await field(page, 'Votre mot').fill('Marraine');
  await button(page, 'Continuer').tap();
  await radio(page, /^Choisir moi-même/).tap();
  await button(page, 'Stock').tap();

  // Closed, and opened again later.
  await page.goto('./');
  await page.goto('circle');
  await button(page, 'Finir d’inviter Mamie').tap();
  await expect(page.getByTestId('step')).toContainText('Étape 2 sur 3');
  await expect(radio(page, /^Choisir moi-même/)).toBeChecked();
  await expect(page.getByTestId('preview')).toContainText('Mamie verrarappels et rendez-vous, stock');
  await button(page, 'Retour').last().tap();
  await expect(field(page, 'Son nom, pour vous')).toHaveValue('Mamie');
  await expect(field(page, 'Votre mot')).toHaveValue('Marraine');

  page.once('dialog', (d) => void d.accept());
  await button(page, 'Recommencer').tap();
  await expect(field(page, 'Son nom, pour vous')).toHaveValue('');
  expect(s.writes).toEqual([]);
});

test('one card for someone on both sides, saying who sees what and what waits', async ({ page }) => {
  await server(page, {
    shares: both,
    relations: [{ other_id: SAM, relation: 'partner', label: null, nickname: 'Sammy' }],
    messages: [{ owner_id: ME, thread: 'list:courses', author_id: SAM, created_at: new Date(Date.now() - 60_000).toISOString() }],
  });
  await page.goto('circle');
  const card = page.getByTestId('circle-person');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Sammy');
  await expect(card).toContainText('Partenaire · Sur remeed : Sam');
  await expect(card).toContainText('Voit chez moi : rappels et rendez-vous, stock, listes (peut ajouter)');
  await expect(card).toContainText('Je vois chez Sammy : rappels et rendez-vous (lecture seule)');
  await expect(card.getByTestId('person-seen')).toHaveText('Pas encore ouvert');

  // Reading the discussion takes the "unread" away.
  await card.getByRole('button', { name: '1 message non lu · Sammy' }).tap();
  await expect(page).toHaveURL(/thread\/list/);
  await expect(field(page, 'Message')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('circle-person')).toBeVisible();
  await expect(page.getByRole('button', { name: /message non lu/ })).toHaveCount(0);
});

test('changing what someone sees: previewed, then saved; opening the page changes nothing', async ({ page }) => {
  const s = await server(page, { shares: [{ role: 'viewer', scopes: ['stock'] }] });
  await page.goto(`circle/person?id=${SAM}`);
  const mine = page.getByTestId('at-mine');
  await expect(mine.getByTestId('current-choice')).toHaveText('Personnalisé');
  await expect(mine.getByTestId('preview')).toContainText('Sam verrastock');
  await expect(page.getByTestId('at-theirs')).toContainText('Sam ne partage rien avec vous.');
  expect(s.writes).toEqual([]);

  await button(page, 'Changer les accès').tap();
  await expect(radio(page, /^Choisir moi-même/)).toBeChecked();
  await radio(page, /^Aide au quotidien/).tap();
  await expect(mine.getByTestId('preview')).toContainText('Sam pourraajouter et cocher');
  expect(s.writes).toEqual([]);
  await button(page, 'Enregistrer').first().tap();
  await expect(mine.getByTestId('current-choice')).toHaveText('Aide au quotidien');
  expect(s.writes.map((w) => [w.method, w.path, w.body])).toEqual([['PATCH', 'shares', { role: 'editor', scopes: ['reminders', 'stock', 'lists'] }]]);
});

test('who someone is to me is saved for me, and hidden while the database cannot keep it', async ({ page }) => {
  const s = await server(page, { shares: both });
  await page.goto(`circle/person?id=${SAM}`);
  const words = page.getByTestId('my-words');
  await words.getByRole('button').first().tap(); // closed on its title
  await expect(words).toContainText('Vous seul·e le voyez.');
  await words.getByRole('button', { name: 'Frère ou sœur', exact: true }).tap();
  await words.getByRole('textbox', { name: 'Le nom sous lequel vous retenez cette personne' }).fill('Frangin');
  await words.getByRole('button', { name: 'Enregistrer', exact: true }).tap();
  await expect.poll(() => s.writes.find((w) => w.path === 'circle_relations')?.body).toEqual({ user_id: ME, other_id: SAM, relation: 'sibling', label: null, nickname: 'Frangin' });
  await expect(page.getByRole('heading', { name: 'Frangin', exact: true })).toBeVisible();

  const old = await page.context().newPage();
  await server(old, { shares: both, relations: 'missing' });
  await old.goto(`circle/person?id=${SAM}`);
  await expect(old.getByTestId('at-mine')).toBeVisible();
  await expect(old.getByTestId('my-words')).toHaveCount(0);
  await expect(old.getByText(/Ça n’a pas marché|Impossible/)).toHaveCount(0);
});

test('removing someone says the consequence first, and leaving keeps the other way', async ({ page }) => {
  const s = await server(page, { shares: both });
  await page.goto(`circle/person?id=${SAM}`);
  await page.getByTestId('stop-sharing').getByRole('button').first().tap(); // closed on its title
  await expect(page.getByTestId('stop-sharing')).toContainText('Sam ne verra plus rien chez vous');
  let asked = '';
  page.once('dialog', (d) => {
    asked = d.message();
    void d.accept();
  });
  await button(page, 'Retirer Sam de chez moi').tap();
  await expect(page.getByTestId('at-mine')).toContainText('Sam ne voit rien chez vous.');
  expect(asked).toContain('Sam ne verra plus rien chez vous');
  expect(s.shares.map((x) => x.owner_id)).toEqual([SAM]);

  page.once('dialog', (d) => void d.accept());
  await button(page, 'Quitter l’espace de Sam').tap();
  await expect(page).toHaveURL(/\/circle$/);
  await expect(page.getByTestId('circle-empty')).toBeVisible();
});

test('a half-written invitation is not replaced unasked', async ({ page }) => {
  await server(page, { shares: [{ owner_id: SAM, member_id: ME }] });
  await page.goto('circle/invite');
  await field(page, 'Son nom, pour vous').fill('Mamie');
  await page.goto(`circle/person?id=${SAM}`);
  let asked = '';
  page.once('dialog', (d) => {
    asked = d.message();
    void d.dismiss();
  });
  await button(page, 'Partager avec Sam').tap();
  await expect.poll(() => asked).toContain('pour Mamie');
  await expect(page).toHaveURL(/circle\/person/);
  page.once('dialog', (d) => void d.accept());
  await button(page, 'Partager avec Sam').tap();
  await expect(field(page, 'Son nom, pour vous')).toHaveValue('Sam');
});

test('old addresses still lead somewhere: Réglages → Partage, and a notification link', async ({ page }) => {
  await server(page, { shares: both });
  await page.goto('settings/circle');
  await expect(page.getByTestId('circle-card')).toBeVisible();
  await button(page, 'Ouvrir mon cercle').tap();
  await expect(page.getByTestId('circle-person')).toBeVisible();
  // What push notifications open.
  await page.goto(`circle/${SAM}`);
  await expect(page.getByText('Rappels à venir')).toBeVisible();
});

test('offline: what was last known is shown and said, and can be tried again', async ({ page }) => {
  const s = await server(page, { shares: both });
  await page.goto('circle');
  await expect(page.getByTestId('circle-person')).toBeVisible();
  s.down = true;
  await page.reload();
  await expect(page.getByTestId('circle-problem')).toContainText('Voici ce qui était connu le');
  await expect(page.getByTestId('circle-person')).toContainText('Sam');
  s.down = false;
  await button(page, 'Réessayer').tap();
  await expect(page.getByTestId('circle-problem')).toHaveCount(0);
});

test('nothing known and no connection: an error with a way to try again', async ({ page }) => {
  const s = await server(page, { shares: both });
  s.down = true;
  await page.goto('circle');
  await expect(page.getByTestId('circle-problem')).toContainText('Impossible de charger votre cercle.');
  await expect(page.getByTestId('circle-person')).toHaveCount(0);
  s.down = false;
  await button(page, 'Réessayer').tap();
  await expect(page.getByTestId('circle-person')).toBeVisible();
});
