import { expect, type Page, test } from '@playwright/test';
import { AGREED, CONSENT_STATE } from './agreed';

// Meed Tutors and Meedlings (docs/TUTORS.md), against a pretend Supabase: closed, there is no trace of it; open, the
// setup from both phones. The real rules are the database's: supabase/tests/tutors.sql.

const A = '00000000-0000-4000-8000-00000000000a'; // an adult
const K = '00000000-0000-4000-8000-00000000000c'; // a child
const T = '00000000-0000-4000-8000-00000000000d'; // another tutor
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const CODE = 'ABCDE01234';
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const box = (page: Page) => page.getByRole('checkbox');

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = (id: string, email = 'a@test.invalid') => ({
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id, aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
});

type Phone = { user?: string; email?: string; seen?: number };
async function device(page: Page, { user, email, seen = 2 }: Phone) {
  await page.addInitScript(
    ([key, s, n]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      if (s) localStorage.setItem(key, s);
      if (n) localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: n, setupDone: true }, version: 0 }));
    },
    [SESSION_KEY, user ? JSON.stringify(session(user, email)) : '', seen] as const,
  );
}

const minor = (o: object = {}) => ({
  band: 'child', age: 8, birth: '2018-03-04', ends_on: '2036-03-04', made: 'new',
  tutors: [{ id: A, name: 'Alex', since: '2026-12-01T10:00:00Z' }],
  consent: { given: true, at: '2026-12-01T10:00:00Z', by: 'Alex', own_due: false }, deletion: null, ...o,
});
const child = (o: object = {}) => ({ ...minor(), id: K, name: 'Léa', opened: true, since: '2026-12-01T10:00:00Z', ...o });
const open = (o: object = {}) => ({ open: true, me: null, children: [], news: [], ...o });
const soon = () => new Date(Date.now() + 9.5 * 60_000).toISOString();

type Call = { path: string; body: Record<string, unknown>; url: string };
type Answers = Record<string, unknown | ((body: Record<string, unknown>) => unknown)>;
/** `answers`: by RPC name, or `fn:<function>:<action>`. Changed by a test as it goes. A refusal of a function is { error }. */
async function server(page: Page, answers: Answers, names: Record<string, string> = { [A]: 'Alex' }) {
  const calls: Call[] = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const json = (body: unknown, status = 200) => ({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (answers.down) return route.abort();
    const body = (req.postData()?.startsWith('{') ? req.postDataJSON() : {}) as Record<string, unknown>;
    const p = url.pathname;
    calls.push({ path: p, body, url: req.url() });
    const say = (key: string) => {
      const a = answers[key];
      return typeof a === 'function' ? (a as (b: object) => unknown)(body) : a;
    };
    if (p === '/auth/v1/settings') return route.fulfill(json({}));
    if (p === '/auth/v1/verify') return route.fulfill(json(session(K, 'x@meedling.invalid')));
    if (p === '/auth/v1/user') return route.fulfill(json(session(A).user));
    if (p === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors });
    if (p === CONSENT_STATE) return route.fulfill(json(answers.consent ?? AGREED));
    if (p.startsWith('/functions/v1/')) {
      const got = say(`fn:${p.slice('/functions/v1/'.length)}:${String(body.action)}`) as { error?: string } | undefined;
      return route.fulfill(json(got ?? { error: 'server' }, got && !got.error ? 200 : 400));
    }
    if (p.startsWith('/rest/v1/rpc/')) {
      const got = say(p.slice('/rest/v1/rpc/'.length));
      return got === undefined ? route.fulfill(json({ code: 'PGRST202', message: 'no such function' }, 404)) : route.fulfill(json(got));
    }
    if (p === '/rest/v1/profiles' && req.method() === 'GET') return route.fulfill(json(Object.entries(names).filter(([id]) => url.search.includes(id)).map(([user_id, name]) => ({ user_id, name, color: null }))));
    if (p === '/rest/v1/shares' && req.method() === 'GET') return route.fulfill(json(answers.shares ?? []));
    return route.fulfill(json([], req.method() === 'GET' ? 200 : 201));
  });
  return { calls, said: (path: string) => calls.filter((c) => c.path.endsWith(path)).map((c) => c.body) };
}

/** The code never goes anywhere but in the body of what trades it. */
const noCodeInAddresses = (calls: Call[]) => expect(calls.map((c) => c.url).join()).not.toMatch(/ABCDE-?01234/);

test.describe('closed', () => {
  for (const [what, state] of [['said by the server', { open: false }], ['a server without it', undefined]] as const) {
    test(`no trace: ${what}`, async ({ page }) => {
      await device(page, { user: A });
      const { calls } = await server(page, { tutors_state: state });
      await page.goto('settings/circle');
      await expect(page.getByTestId('circle-card')).toBeVisible();
      await expect.poll(() => calls.some((c) => c.path.endsWith('/tutors_state'))).toBe(true);
      await page.waitForTimeout(300);
      await expect(page.getByText(/Meed Tutor|Meedling/)).toHaveCount(0);
      await page.goto('circle');
      await expect(page.getByTestId('circle-empty')).toBeVisible();
      await expect(page.getByText(/Meed Tutor|Meedling/)).toHaveCount(0);
      for (const path of ['tutors', 'tutors/new', `tutors/child?id=${K}`]) {
        await page.goto(path);
        await expect(page.getByText('Page introuvable')).toBeVisible();
      }
      expect(await page.evaluate(() => localStorage.getItem('tutors-state'))).toBeNull();
    });
  }

  test('signed out: nothing on the sign-in form, and a code leads nowhere', async ({ page }) => {
    await device(page, {});
    await server(page, { tutors_open: false, 'fn:tutors:peek': { error: 'closed' } });
    await page.goto('settings/account');
    await expect(button(page, 'Se connecter').first()).toBeVisible();
    await page.waitForTimeout(300);
    await expect(button(page, "J’ai un code")).toHaveCount(0);
    await page.goto(`meedling#${CODE}`);
    await expect(page.getByText('Page introuvable')).toBeVisible();
  });
});

test('a tutor makes an account for a child of 8, and its phone is linked', async ({ page }) => {
  await device(page, { user: A });
  const answers: Answers = {
    tutors_state: open(),
    minor_age: { band: 'child', age: 8 },
    'fn:tutors:create': { minor: K, id: 'c1', code: CODE, expires_at: soon() },
    tutor_code_state: { status: 'waiting', name: null, minor: K },
  };
  const { calls, said } = await server(page, answers);
  await page.goto('settings/circle');
  await page.getByTestId('tutors-entry').tap();
  await expect(page.getByTestId('tutors-intro')).toContainText('Rien n’est surveillé en secret');
  await button(page, 'Ajouter un enfant').tap();
  await page.getByTestId('which-new').tap();
  await page.getByLabel('Son prénom').fill('Léa');
  await button(page, 'Continuer').tap();
  await expect(page.getByTestId('step')).toHaveText('Étape 2 sur 6');
  await page.getByLabel('Date de naissance').fill('2018-03-04');
  await button(page, 'Continuer').tap();
  await button(page, 'Diabète').tap();
  await button(page, 'Continuer').tap();
  // The declaration, said to be one; nothing goes on without it.
  await expect(page.getByText(/une déclaration, pas une preuve/)).toBeVisible();
  await expect(button(page, 'Continuer')).toBeDisabled();
  await box(page).tap();
  await button(page, 'Continuer').tap();
  await expect(page.getByTestId('storage-terms')).toContainText('HDS');
  await expect(button(page, 'Créer le compte')).toBeDisabled();
  expect(said('/tutors')).toEqual([]);
  await box(page).tap();
  await button(page, 'Créer le compte').tap();
  await expect(page.getByTestId('code-text')).toHaveText('ABCDE-01234');
  await expect(page.getByTestId('qr')).toBeVisible();
  expect(said('/functions/v1/tutors')).toEqual([{ action: 'create', name: 'Léa', birth: '2018-03-04', follow: ['diabetes'], text: 1, consent: 1 }]);
  answers.tutor_code_state = { status: 'done', name: null, minor: K };
  answers.tutors_state = open({ children: [child()] });
  await expect(page.getByTestId('tutor-done')).toContainText('Le téléphone de Léa est relié', { timeout: 10_000 });
  await button(page, 'Terminer').tap();
  await expect(page.getByTestId('child-card')).toContainText('8 ans');
  noCodeInAddresses(calls);
});

test('from 15, storage and what to follow are not asked from the tutor', async ({ page }) => {
  await device(page, { user: A });
  const { said } = await server(page, {
    tutors_state: open(),
    minor_age: { band: 'teen', age: 16 },
    'fn:tutors:create': { minor: K, id: 'c1', code: CODE, expires_at: soon() },
    tutor_code_state: { status: 'waiting', name: null, minor: K },
  });
  await page.goto('tutors/new');
  await page.getByTestId('which-new').tap();
  await page.getByLabel('Son prénom').fill('Noa');
  await button(page, 'Continuer').tap();
  await page.getByLabel('Date de naissance').fill('2010-03-04');
  await button(page, 'Continuer').tap();
  await expect(page.getByText(/Noa a 15 ans ou plus/)).toBeVisible();
  await box(page).tap();
  await button(page, 'Créer le compte').tap();
  await expect(page.getByTestId('code-shown')).toBeVisible();
  expect(said('/functions/v1/tutors')).toEqual([{ action: 'create', name: 'Noa', birth: '2010-03-04', follow: [], text: 1, consent: null }]);
});

test('an adult birth date, and a first name asked when there is none', async ({ page }) => {
  await device(page, { user: A });
  const { calls } = await server(page, { tutors_state: open(), minor_age: { error: 'age' } }, {});
  await page.goto('tutors/new');
  await page.getByTestId('which-linked').tap();
  await page.getByLabel('Date de naissance').fill('1990-01-01');
  await button(page, 'Continuer').tap();
  await expect(page.getByTestId('tutor-problem')).toHaveText("Il faut d’abord un prénom.");
  await page.getByLabel('Votre prénom, comme votre enfant vous appelle').fill('Alex');
  await button(page, 'Continuer').tap();
  await expect(page.getByTestId('tutor-problem')).toContainText('moins de 18 ans');
  expect(calls.some((c) => c.path === '/rest/v1/profiles' && c.body.name === 'Alex')).toBe(true);
});

test("the child's new phone: a tap, then it is theirs, and says who sees what", async ({ page }) => {
  await device(page, { seen: 0 });
  const answers: Answers = {
    tutors_open: true,
    'fn:tutors:peek': { kind: 'phone', tutor: 'Alex', minor: 'Léa', handover: false, band: 'child', birth: null, expires_at: soon() },
    'fn:tutors:open': { token_hash: 'th', type: 'magiclink', name: 'Léa', tutor: 'Alex', follow: ['diabetes'] },
    tutors_state: open({ me: minor() }),
  };
  const { calls, said } = await server(page, answers);
  await page.goto(`meedling#ABCDE-01234`);
  await expect(page.getByTestId('phone-ask')).toContainText('Bonjour Léa !');
  // The address no longer holds the code, and nothing was opened by looking.
  await page.waitForTimeout(500);
  expect(new URL(page.url()).hash).toBe('');
  await expect(page.getByTestId('what-tutors-see')).toContainText('Ils ne voient pas');
  expect(said('/functions/v1/tutors')).toEqual([{ action: 'peek', code: CODE }]);
  await button(page, 'Ouvrir mon remeed').tap();
  await expect(page.getByTestId('phone-opened')).toBeVisible();
  await expect(page.getByTestId('help-lines')).toContainText("119, gratuit, jour et nuit, il n’apparaît pas sur les factures");
  expect(said('/auth/v1/verify')).toMatchObject([{ token_hash: 'th', type: 'magiclink' }]);
  await button(page, 'Voir ma page').tap();
  await expect(page.getByTestId('my-tutors')).toContainText('Alex');
  await expect(page.getByTestId('my-tutors')).toContainText('depuis le 1 décembre 2026');
  await expect(page.getByTestId('my-storage')).toContainText('Alex a dit oui');
  noCodeInAddresses(calls);

  // Later, without a connection: who they are, and where to get help, are still there.
  answers.down = true;
  await page.goto('tutors');
  await expect(page.getByTestId('my-tutors')).toContainText('Alex');
  for (const n of ['119', '15 (Samu)', '112', '3114']) await expect(button(page, `Appeler le ${n}`)).toBeVisible();
  // Réglages: no address, no password, no deletion, and storage is not theirs to change.
  answers.down = false;
  await page.goto('settings/account');
  await expect(page.getByTestId('minor-delete')).toBeVisible();
  await expect(page.getByText('meedling.invalid')).toHaveCount(0);
  await expect(button(page, 'Supprimer mon compte')).toHaveCount(0);
  await expect(page.getByTestId('storage-card').getByTestId('tutor-answers')).toBeVisible();
  await expect(button(page, 'Ne plus stocker en ligne')).toHaveCount(0);
});

test('a phone already signed in to an account is left alone', async ({ page }) => {
  await device(page, { user: T });
  const { said } = await server(page, { tutors_state: open(), 'fn:tutors:peek': { kind: 'phone', tutor: 'Alex', minor: 'Léa', handover: false, band: 'child', birth: null, expires_at: soon() } });
  await page.goto('meedling');
  await page.getByLabel('Le code').fill('abc');
  await button(page, 'Continuer').tap();
  await expect(page.getByText("Ce code n’a pas la bonne forme")).toBeVisible();
  await page.getByLabel('Le code').fill('abcde o1234');
  await button(page, 'Continuer').tap();
  await expect(page.getByTestId('phone-ask')).toContainText('déjà connecté à un compte');
  await expect(button(page, 'Ouvrir mon remeed')).toHaveCount(0);
  expect(said('/functions/v1/tutors')).toEqual([{ action: 'peek', code: CODE }]);
});

test('a code that was already used says so, and another can be typed', async ({ page }) => {
  await device(page, {});
  await server(page, { tutors_open: true, 'fn:tutors:peek': { error: 'invalid' } });
  await page.goto('settings/account');
  await button(page, "J’ai un code").tap();
  await page.getByLabel('Le code').fill('ABCDE01234');
  await button(page, 'Continuer').tap();
  await expect(page.getByTestId('tutor-problem')).toContainText('il a déjà servi');
  await expect(page.getByLabel('Le code')).toBeVisible();
});

for (const [band, words] of [['child', "C’est un Meed Tutor qui dit oui ou non"], ['teen', "C’est toi qui dis oui ou non"]] as const) {
  test(`a child who has remeed (${band}) reads what it means, then says yes; no is as easy`, async ({ page }) => {
    await device(page, { user: K, email: 'lea@test.invalid' });
    const answers: Answers = {
      tutors_state: open(),
      'fn:tutors:peek': { kind: 'child', tutor: 'Alex', minor: null, handover: false, band, birth: '2012-01-01', expires_at: soon() },
      tutor_code_accept: { id: 'c1', confirm: '012345', until: soon() },
      tutor_code_state: { status: 'taken', name: 'Alex', minor: null },
    };
    const { said } = await server(page, answers, { [K]: 'Léa' });
    await page.goto(`meedling#${CODE}`);
    await expect(page.getByText('Alex veut devenir ton Meed Tutor')).toBeVisible();
    await expect(page.getByTestId('what-tutors-see')).toContainText(words);
    await expect(page.getByTestId('help-lines')).toBeVisible();
    expect(said('/tutor_code_accept')).toEqual([]);
    await button(page, 'Non').tap();
    await expect(page.getByText("Rien n’a été partagé")).toBeVisible();
    expect(said('/tutor_code_accept')).toEqual([]);
    await page.goto('about:blank');
    await page.goto(`meedling#${CODE}`);
    await button(page, 'Oui, je suis d’accord').tap();
    await expect(page.getByTestId('digits')).toContainText('012 345');
    expect(said('/tutor_code_accept')).toEqual([{ p_code: CODE, p_text: 1 }]);
    answers.tutor_code_state = { status: 'done', name: 'Alex', minor: K };
    answers.tutors_state = open({ me: minor({ band, made: 'linked' }) });
    await expect(page.getByTestId('accept-done')).toContainText('Alex est maintenant ton Meed Tutor', { timeout: 10_000 });
    await button(page, 'Voir ma page').tap();
    await expect(page.getByTestId('my-tutors')).toBeVisible();
  });
}

test('a tutor invites another one and types the digits: wrong, then right', async ({ page }) => {
  await device(page, { user: A });
  const answers: Answers = {
    tutors_state: open({ children: [child()] }),
    tutor_invite: { id: 'c2', code: CODE, expires_at: soon() },
    tutor_code_state: { status: 'taken', name: 'Sacha', minor: K },
    tutor_code_confirm: (b: Record<string, unknown>) => (b.p_digits === '012345' ? { ok: true, minor: K } : { error: 'wrong', left: 4 }),
  };
  const { said } = await server(page, answers);
  await page.goto(`tutors/child?id=${K}`);
  await expect(page.getByTestId('child-tutors')).toContainText('Alex (vous)');
  await expect(page.getByTestId('child-tutors')).toContainText('Vous êtes son seul Meed Tutor');
  await expect(button(page, 'Ne plus être Meed Tutor')).toHaveCount(0);
  await button(page, 'Inviter un autre Meed Tutor').tap();
  await expect(page.getByTestId('code-taken')).toContainText('Sacha a dit oui', { timeout: 10_000 });
  await page.getByLabel('Les 6 chiffres').fill('111 111');
  await button(page, 'Confirmer').tap();
  await expect(page.getByText('Encore 4 essais')).toBeVisible();
  await page.getByLabel('Les 6 chiffres').fill('012 345');
  answers.tutors_state = open({ children: [child({ tutors: [...minor().tutors, { id: T, name: 'Sacha', since: '2026-12-20T10:00:00Z' }] })] });
  await button(page, 'Confirmer').tap();
  await expect(page.getByTestId('tutor-said')).toHaveText('Sacha est maintenant Meed Tutor aussi.');
  await expect(page.getByTestId('child-tutors')).toContainText('Sacha');
  await expect(button(page, 'Ne plus être Meed Tutor')).toBeVisible();
  expect(said('/tutor_invite')).toEqual([{ p_minor: K, p_handover: false }]);
});

test('an invited adult declares before accepting, and shows the digits', async ({ page }) => {
  await device(page, { user: T });
  const { said } = await server(
    page,
    {
      tutors_state: open(),
      'fn:tutors:peek': { kind: 'tutor', tutor: 'Alex', minor: 'Léa', handover: false, band: 'child', birth: null, expires_at: soon() },
      tutor_code_accept: { id: 'c2', confirm: '654321', until: soon() },
      tutor_code_state: { status: 'taken', name: 'Alex', minor: K },
    },
    { [T]: 'Sacha' },
  );
  await page.goto(`meedling#${CODE}`);
  await expect(page.getByText('Alex vous invite à devenir Meed Tutor de Léa')).toBeVisible();
  await expect(button(page, 'Accepter')).toBeDisabled();
  await box(page).tap();
  await button(page, 'Accepter').tap();
  await expect(page.getByTestId('digits')).toContainText('654 321');
  // Leaving before they are typed takes the yes back.
  await page.getByRole('button', { name: 'Retour' }).tap();
  await expect.poll(() => said('/tutor_code_cancel')).toEqual([{ p_id: 'c2' }]);
});

test('two children: a card each, and one page never shows the other', async ({ page }) => {
  await device(page, { user: A });
  const N = '00000000-0000-4000-8000-00000000000e';
  await server(page, {
    tutors_state: open({
      children: [child(), child({ id: N, name: 'Noa', band: 'teen', age: 16, made: 'linked', consent: null, tutors: [...minor().tutors, { id: T, name: 'Sacha', since: '2026-12-20T10:00:00Z' }] })],
      news: [
        { id: 2, minor_id: N, kind: 'joined', at: '2026-12-20T10:00:00Z', minor: 'Noa', actor_id: T, actor: 'Sacha', other: null },
        { id: 1, minor_id: K, kind: 'opened', at: '2026-12-01T10:00:00Z', minor: 'Léa', actor_id: A, actor: 'Alex', other: null },
      ],
    }),
  });
  await page.goto('tutors');
  await expect(page.getByTestId('child-card')).toHaveCount(2);
  await button(page, 'Gérer le compte de Noa').tap();
  await expect(page.getByTestId('child-phone')).toContainText('se connecte avec son propre compte');
  await expect(page.getByTestId('child-storage')).toContainText("n’a pas encore répondu");
  await expect(page.getByTestId('tutor-news').last()).toContainText('Sacha est maintenant Meed Tutor de Noa');
  await expect(page.getByTestId('tutor-news').last()).not.toContainText('Léa');
  // On its own, nothing of the other child anywhere on the page.
  await page.goto(`tutors/child?id=${N}`);
  await expect(page.getByTestId('child-phone')).toBeVisible();
  await expect(page.getByText('Léa')).toHaveCount(0);
});

test("deleting a child's account: asked, stoppable, then confirmed with the first name", async ({ page }) => {
  await device(page, { user: A });
  const answers: Answers = { tutors_state: open({ children: [child()] }), minor_delete_ask: { ok: true }, minor_delete_confirm: { ok: true }, 'fn:account:delete-minor': { ok: true } };
  const { said } = await server(page, answers);
  await page.goto(`tutors/child?id=${K}`);
  await button(page, 'Supprimer son compte').tap();
  await expect(page.getByTestId('ask-deletion')).toContainText('sans retour possible');
  answers.tutors_state = open({ children: [child({ deletion: { at: '2026-12-20T10:00:00Z', by: 'Alex', from: '2026-12-20T10:00:00Z' } })] });
  await button(page, 'Demander la suppression').tap();
  await expect(button(page, 'Arrêter la suppression')).toBeVisible();
  await expect(button(page, 'Supprimer définitivement')).toBeDisabled();
  await page.getByLabel('Son prénom').fill('léa');
  answers.tutors_state = open();
  await button(page, 'Supprimer définitivement').tap();
  await expect(page.getByTestId('tutor-said')).toHaveText('Le compte de Léa a été supprimé.');
  expect(said('/functions/v1/account')).toEqual([{ action: 'delete-minor', confirm: K }]);
});

test('a lost phone: the others are signed out only once that is confirmed', async ({ page }) => {
  await device(page, { user: A });
  const { said } = await server(page, { tutors_state: open({ children: [child()] }), meedling_code: { id: 'c3', code: CODE, expires_at: soon() }, tutor_code_state: { status: 'waiting', name: null, minor: K } });
  await page.goto(`tutors/child?id=${K}`);
  page.once('dialog', (d) => void d.dismiss());
  await button(page, 'Téléphone perdu ou volé').tap();
  expect(said('/meedling_code')).toEqual([]);
  page.once('dialog', (d) => void d.accept());
  await button(page, 'Téléphone perdu ou volé').tap();
  await expect(page.getByTestId('code-shown')).toBeVisible();
  expect(said('/meedling_code')).toEqual([{ p_minor: K, p_end: true }]);
});

test('at 15, one question; at 18, who stays', async ({ page }) => {
  await device(page, { user: K });
  const answers: Answers = { tutors_state: open({ me: minor({ band: 'teen', age: 15, consent: { given: true, at: '2026-12-01T10:00:00Z', by: 'Alex', own_due: true } }) }), minor_own_yes: { ok: true }, adult_answer: { ok: true } };
  const { said } = await server(page, answers, { [K]: 'Léa' });
  await page.goto('tutors');
  await expect(page.getByTestId('own-due')).toContainText("c’est toi qui décides");
  answers.tutors_state = open({ me: minor({ band: 'teen', age: 15, consent: { given: true, at: '2026-12-23T10:00:00Z', by: null, own_due: false } }) });
  await button(page, 'Oui, continuer').tap();
  await expect(page.getByTestId('my-storage')).toContainText('Tu as dit oui');
  expect(said('/minor_own_yes')).toEqual([{ p_version: 1 }]);

  answers.tutors_state = open({ me: minor({ band: 'adult', age: 18 }) });
  await page.goto('circle');
  await expect(page.getByTestId('tutors-entry')).toContainText('Tu as 18 ans');
  await page.getByTestId('tutors-entry').tap();
  await expect(page.getByTestId('adult-question')).toContainText("s’est arrêté tout seul");
  answers.tutors_state = open();
  await button(page, 'Ne pas garder Alex').tap();
  await expect.poll(() => said('/adult_answer')).toEqual([{ p_tutor: A, p_keep: false }]);
});

test("in the circle, a tutor can't be removed or narrowed, and it says where to look", async ({ page }) => {
  await device(page, { user: K });
  await server(page, { tutors_state: open({ me: minor() }), shares: [{ owner_id: K, member_id: A, role: 'editor', scopes: ['reminders', 'stock'], notify: [], created_at: '2026-12-01T10:00:00Z' }] }, { [K]: 'Léa', [A]: 'Alex' });
  await page.goto(`circle/person?id=${A}`);
  await expect(page.getByTestId('tutor-tie')).toContainText('un de tes Meed Tutors');
  await expect(page.getByTestId('at-mine')).toBeVisible();
  await expect(page.getByTestId('stop-sharing')).toHaveCount(0);
  await expect(button(page, 'Changer')).toHaveCount(0);
});

test("a child's only tutor is told why their own account stays", async ({ page }) => {
  await device(page, { user: A });
  await server(page, { tutors_state: open({ children: [child()] }), 'fn:account:delete': { error: 'last_tutor', children: [{ id: K, name: 'Léa' }] } });
  await page.goto('settings/account');
  page.once('dialog', (d) => void d.accept());
  await button(page, 'Supprimer mon compte').tap();
  await expect(page.getByText(/seul Meed Tutor d’un enfant/)).toBeVisible();
});
