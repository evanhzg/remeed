import { type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';
import { AGREED, CONSENT_STATE } from './agreed';

// Instant connection between two phones, against one pretend Supabase that both talk to. It plays the
// functions of 20270103000000_connect.sql; the rules themselves are checked by supabase/tests/connect.sql.

const ANA = '00000000-0000-4000-8000-00000000000a'; // shares
const LOU = '00000000-0000-4000-8000-00000000000b'; // will see
const TOKEN = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const PARIS = { latitude: 48.8566123, longitude: 2.3522987 };
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const step = (page: Page) => page.getByTestId('connect-step');

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = (id: string) => ({
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.x`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: exp,
  refresh_token: 'r',
  user: { id, aud: 'authenticated', role: 'authenticated', email: `${id.slice(-1)}@test.invalid`, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
});

type Req = { id: string; owner: string; member: string; role: string; scopes: string[]; state: 'asked' | 'accepted' | 'done' | 'ended'; code?: string; tries: number };

/** What both phones talk to. */
class Server {
  names: Record<string, string> = { [ANA]: 'Ana', [LOU]: 'Lou' };
  tags: Record<string, string> = { [LOU]: 'lou_31' };
  available: Record<string, { token: string; lat?: number; lon?: number }> = {};
  requests: Req[] = [];
  shares: { owner_id: string; member_id: string; role: string; scopes: string[]; notify: string[]; created_at: string }[] = [];
  blocks: { id: string; by: string; who: string; name: string }[] = [];
  calls: { me: string; fn: string; body: Record<string, unknown> }[] = [];
  down = new Set<string>();
  /** Without the migration. */
  old = false;
  code = '012345';

  private view(me: string) {
    const show = (r?: Req) => {
      if (!r) return null;
      const other = r.owner === me ? r.member : r.owner;
      return { id: r.id, name: this.names[other] ?? null, role: r.role, scopes: r.scopes, state: r.state, left: r.state === 'asked' || r.state === 'accepted' ? 110 : 0, person: r.state === 'done' ? other : null };
    };
    const a = this.available[me];
    return {
      tag: this.tags[me] ?? null,
      available: a ? { token: a.token, near: a.lat !== undefined, left: 290 } : null,
      incoming: show(this.requests.findLast((r) => r.member === me)),
      outgoing: show(this.requests.findLast((r) => r.owner === me)),
    };
  }

  rpc(me: string, fn: string, b: Record<string, unknown>): unknown {
    this.calls.push({ me, fn, body: b });
    const no = (error: string, more: object = {}) => ({ ...this.view(me), error, ...more });
    const mine = this.requests.find((r) => r.id === b.p_id && [r.owner, r.member].includes(me));
    switch (fn) {
      case 'connect_state':
        return this.view(me);
      case 'connect_start':
        this.available[me] = { token: this.available[me]?.token ?? TOKEN, ...(b.p_lat === undefined ? {} : { lat: Number(b.p_lat), lon: Number(b.p_lon) }) };
        return this.view(me);
      case 'connect_stop':
        delete this.available[me];
        return this.view(me);
      case 'connect_set_tag':
        if (b.p_tag === 'admin') return no('taken');
        if (b.p_tag === null) delete this.tags[me];
        else this.tags[me] = String(b.p_tag);
        return this.view(me);
      case 'connect_find': {
        const people = Object.entries(this.available)
          .filter(([who, a]) => who !== me && !this.blocks.some((x) => x.by === who && x.who === me) && (a.token === b.p_token || (b.p_tag !== undefined && this.tags[who] === b.p_tag) || (a.lat !== undefined && a.lat === b.p_lat && a.lon === b.p_lon)))
          .map(([who, a]) => ({ token: a.token, name: this.names[who], already: this.shares.some((s) => s.owner_id === me && s.member_id === who) }));
        return { people };
      }
      case 'connect_ask': {
        const who = Object.keys(this.available).find((u) => this.available[u].token === b.p_token);
        if (!who) return no('gone');
        delete this.available[who];
        this.requests.push({ id: `00000000-0000-4000-8000-0000000001${String(this.requests.length).padStart(2, '0')}`, owner: me, member: who, role: String(b.p_role), scopes: b.p_scopes as string[], state: 'asked', tries: 0 });
        return this.view(me);
      }
      case 'connect_accept':
        if (!mine || !['asked', 'accepted'].includes(mine.state)) return no('gone');
        Object.assign(mine, { state: 'accepted', code: this.code });
        return { ...this.view(me), code: this.code };
      case 'connect_confirm':
        if (mine?.state !== 'accepted') return no('gone');
        if (b.p_code !== mine.code) {
          mine.tries++;
          if (mine.tries >= 5) mine.state = 'ended';
          return no('wrong', { tries: 5 - mine.tries });
        }
        mine.state = 'done';
        this.shares.push({ owner_id: mine.owner, member_id: mine.member, role: mine.role, scopes: mine.scopes, notify: [], created_at: new Date().toISOString() });
        return this.view(me);
      case 'connect_end':
        if (mine && ['asked', 'accepted'].includes(mine.state)) mine.state = 'ended';
        return this.view(me);
      case 'connect_block':
        if (!mine) return no('gone');
        mine.state = 'ended';
        this.blocks.push({ id: 'b1', by: me, who: mine.owner, name: this.names[mine.owner] });
        return this.view(me);
      case 'connect_unblock':
        this.blocks = this.blocks.filter((x) => x.id !== b.p_id || x.by !== me);
      // falls through
      case 'connect_blocked':
        return this.blocks.filter((x) => x.by === me).map(({ id, name }) => ({ id, name }));
    }
    return null;
  }

  async serve(context: BrowserContext, me: string) {
    await context.routeWebSocket(/supabase\.co/, () => undefined);
    await context.route(/supabase\.co/, (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const json = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
      if (this.down.has(me)) return route.abort();
      if (url.pathname === CONSENT_STATE) return json(AGREED);
      const fn = /\/rpc\/(connect_\w+)$/.exec(url.pathname)?.[1];
      if (fn) return this.old ? json({ code: 'PGRST202', message: 'no such function' }, 404) : json(this.rpc(me, fn, (req.postDataJSON() as Record<string, unknown> | null) ?? {}));
      if (url.pathname === '/rest/v1/profiles') {
        if (req.method() === 'POST') this.names[me] = (req.postDataJSON() as { name: string }).name;
        const asked = url.searchParams.get('user_id') ?? '';
        return json(Object.entries(this.names).filter(([id]) => asked.includes(id)).map(([user_id, name]) => ({ user_id, name })), req.method() === 'POST' ? 201 : 200);
      }
      if (url.pathname === '/rest/v1/shares') return json(this.shares.filter((s) => (url.searchParams.has('owner_id') ? s.owner_id : s.member_id) === me));
      return json([], req.method() === 'GET' ? 200 : 201);
    });
  }
}

/** A phone, signed in as `me`. */
async function phone(browser: Browser, server: Server, me: string, opts: { place?: boolean; theme?: 'dark' | 'light' } = {}) {
  const base = test.info().project.use;
  const context = await browser.newContext({ ...base, ...(opts.place ? { geolocation: PARIS, permissions: ['geolocation'] } : {}) });
  await context.addInitScript(
    ([key, s, theme]) => {
      if (localStorage.getItem('test-ready')) return;
      localStorage.setItem('test-ready', '1');
      localStorage.setItem(key, s);
      localStorage.setItem('remeed-theme', theme);
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2 }, version: 0 }));
    },
    [SESSION_KEY, JSON.stringify(session(me)), opts.theme ?? 'light'] as const,
  );
  await server.serve(context, me);
  const page = await context.newPage();
  return page;
}

async function available(page: Page) {
  await page.goto('connect');
  await button(page, 'On partage avec moi').tap();
  await button(page, 'Me rendre disponible').tap();
  await expect(step(page)).toHaveText('Vous êtes disponible');
}
async function sender(page: Page) {
  await page.goto('connect');
  await button(page, 'Je partage mon espace').tap();
}
async function byTag(page: Page, tag = 'lou_31') {
  await field(page, 'Son @tag').fill(tag);
  await button(page, 'Chercher').tap();
}

test('two phones: available, found by @tag, accepted, the code, and both are told', async ({ browser }) => {
  const server = new Server();
  const [ana, lou] = [await phone(browser, server, ANA), await phone(browser, server, LOU)];
  await available(lou);
  await expect(lou.getByRole('img', { name: 'Code QR à scanner pour vous trouver' })).toBeVisible();
  await expect(lou.getByTestId('connect-available')).toContainText('@lou_31');
  await expect(lou.getByTestId('connect-left')).toHaveText(/^Encore 4:\d\d$/);

  await sender(ana);
  await byTag(ana, 'personne');
  await expect(ana.getByTestId('connect-nobody')).toContainText('Personne de disponible');
  await byTag(ana);
  await button(ana, 'Demander à Lou').tap();
  await expect(step(ana)).toHaveText('Demande envoyée à Lou');

  // No reload: the receiver's page sees it come.
  await expect(step(lou)).toHaveText('Ana veut partager son espace avec vous');
  await expect(lou.getByTestId('connect-announce')).toHaveText('Ana veut partager son espace avec vous');
  await expect(lou.getByTestId('connect-asked')).toContainText('Rappels et rendez-vous');
  await expect(lou.getByTestId('connect-asked')).toContainText('En lecture seule');
  await button(lou, 'Accepter').tap();
  await expect(lou.getByRole('img', { name: 'Code : 0 1 2 3 4 5' })).toBeVisible();
  await expect(lou.getByTestId('connect-announce')).toHaveText('Dites ce code à Ana : 0 1 2 3 4 5');

  await expect(step(ana)).toHaveText('Lou a accepté');
  expect(server.shares).toEqual([]);
  await field(ana, 'Code à 6 chiffres').fill('99 99-99');
  await button(ana, 'Connecter').tap();
  await expect(ana.getByTestId('connect-error')).toHaveText("Ce n'est pas le bon code. Encore 4 essais.");
  await expect(field(ana, 'Code à 6 chiffres')).toHaveValue('');
  await field(ana, 'Code à 6 chiffres').fill('012 345');
  await button(ana, 'Connecter').tap();

  await expect(step(ana)).toHaveText("C'est fait");
  await expect(ana.getByTestId('connect-done')).toContainText('Lou est dans votre cercle et voit');
  expect(server.shares).toMatchObject([{ owner_id: ANA, member_id: LOU, role: 'viewer', scopes: ['reminders'] }]);
  await expect(lou.getByTestId('join-done')).toContainText('Vous êtes dans le cercle de Ana');
  await button(ana, 'Voir mon cercle').tap();
  await expect(ana).toHaveURL(/\/circle$/);
  await expect(ana.getByTestId('circle-person')).toContainText('Lou');
  await button(lou, "Ouvrir l'espace de Ana").tap();
  await expect(lou).toHaveURL(new RegExp(`/circle/${ANA}`));
});

test('the link of the QR code finds the person; a reload and a lost connection pick up where it was', async ({ browser }) => {
  const server = new Server();
  const [ana, lou] = [await phone(browser, server, ANA), await phone(browser, server, LOU)];
  await available(lou);
  await ana.goto(`connect?with=${TOKEN}`);
  await button(ana, 'Voir et ajouter').tap();
  await button(ana, 'Demander à Lou').tap();
  await expect(step(ana)).toHaveText('Demande envoyée à Lou');
  await ana.reload();
  await expect(step(ana)).toHaveText('Demande envoyée à Lou');

  await expect(lou.getByTestId('connect-asked')).toContainText('Vous pourrez aussi ajouter');
  await button(lou, 'Accepter').tap();
  await expect(lou.getByTestId('connect-code')).toBeVisible();
  await lou.reload();
  // The same code, not a new one that would undo the first.
  await expect(lou.getByRole('img', { name: 'Code : 0 1 2 3 4 5' })).toBeVisible();
  expect(server.calls.filter((x) => x.fn === 'connect_accept')).toHaveLength(1);

  await expect(step(ana)).toHaveText('Lou a accepté');
  server.down.add(ANA);
  await expect(ana.getByTestId('connect-lost')).toContainText('reprend toute seule');
  server.down.delete(ANA);
  await expect(ana.getByTestId('connect-lost')).toHaveCount(0);
  await field(ana, 'Code à 6 chiffres').fill('012345');
  await button(ana, 'Connecter').tap();
  await expect(step(ana)).toHaveText("C'est fait");
  await expect(lou.getByTestId('join-done')).toBeVisible();
});

test('refused, blocked or out of tries: the sender is told plainly, and nothing is shared', async ({ browser }) => {
  const server = new Server();
  const [ana, lou] = [await phone(browser, server, ANA), await phone(browser, server, LOU)];
  await available(lou);
  await sender(ana);
  await byTag(ana);
  await button(ana, 'Demander à Lou').tap();
  await button(lou, 'Refuser').tap();
  await expect(step(ana)).toHaveText("Ça n'a pas abouti");
  const told = await ana.getByTestId('connect-announce').textContent();
  await expect(step(lou)).toHaveText("Ça n'a pas abouti");

  // Five wrong codes.
  await button(lou, 'Recommencer').tap();
  await expect(step(lou)).toHaveText('Vous êtes disponible');
  await button(ana, 'Recommencer').tap();
  await byTag(ana);
  await button(ana, 'Demander à Lou').tap();
  await button(lou, 'Accepter').tap();
  for (let i = 0; i < 5; i++) {
    await field(ana, 'Code à 6 chiffres').fill('999999');
    await button(ana, 'Connecter').tap();
    if (i < 4) await expect(field(ana, 'Code à 6 chiffres')).toHaveValue('');
  }
  await expect(ana.getByTestId('connect-error')).toContainText("il n'y a plus d'essai");

  // Blocked: the same words as for a refusal, then as for nobody.
  await button(lou, 'Recommencer').tap();
  await expect(step(lou)).toHaveText('Vous êtes disponible');
  await button(ana, 'Recommencer').tap();
  await byTag(ana);
  await button(ana, 'Demander à Lou').tap();
  lou.once('dialog', (d) => void d.accept());
  await button(lou, 'Refuser et bloquer').tap();
  await expect(step(ana)).toHaveText("Ça n'a pas abouti");
  expect(await ana.getByTestId('connect-announce').textContent()).toBe(told);
  await expect(ana.getByTestId('connect-error')).toHaveCount(0);
  await button(lou, 'Recommencer').tap();
  await expect(step(lou)).toHaveText('Vous êtes disponible');
  await button(ana, 'Recommencer').tap();
  await byTag(ana);
  await expect(ana.getByTestId('connect-nobody')).toBeVisible();
  expect(server.shares).toEqual([]);

  // Listed, and undone.
  await button(lou, 'Arrêter').tap();
  await expect(lou.getByTestId('connect-blocked')).toContainText('Ana');
  await button(lou, 'Débloquer Ana').tap();
  await expect(lou.getByTestId('connect-blocked')).toHaveCount(0);
});

test('nearby: asked for at the tap, and only a rounded position leaves the phone', async ({ browser }) => {
  const server = new Server();
  const [ana, lou] = [await phone(browser, server, ANA, { place: true }), await phone(browser, server, LOU, { place: true })];
  await available(lou);
  expect(server.available[LOU].lat).toBeUndefined();
  await button(lou, 'Me laisser trouver autour de moi').tap();
  await expect(lou.getByTestId('connect-available')).toContainText('On peut aussi vous trouver autour de vous');
  await sender(ana);
  await button(ana, 'Autour de moi').tap();
  await expect(button(ana, 'Demander à Lou')).toBeVisible();
  const sent = server.calls.filter((x) => x.body.p_lat !== undefined).map((x) => x.body);
  expect(sent).toEqual([{ p_lat: 48.857, p_lon: 2.352 }, { p_lat: 48.857, p_lon: 2.352 }]);
});

test('position refused: the QR code and the @tag stay', async ({ browser }) => {
  const server = new Server();
  const lou = await phone(browser, server, LOU);
  await lou.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, no) => no?.({ code: 1 } as GeolocationPositionError);
  });
  await available(lou);
  await button(lou, 'Me laisser trouver autour de moi').tap();
  await expect(lou.getByRole('alert')).toContainText('Le code QR et le @tag marchent sans elle');
  await expect(lou.getByTestId('qr')).toBeVisible();
});

test('a name first, then a @tag of one’s own', async ({ browser }) => {
  const server = new Server();
  delete server.names[LOU];
  delete server.tags[LOU];
  const lou = await phone(browser, server, LOU);
  await lou.goto('connect');
  await field(lou, 'Votre nom').fill('Lou');
  await button(lou, 'Continuer').tap();
  await button(lou, 'On partage avec moi').tap();
  await button(lou, 'Choisir un @tag').tap();
  await field(lou, '@tag').fill('@Admin');
  await button(lou, 'Enregistrer').tap();
  await expect(lou.getByTestId('connect-error')).toHaveText("Ce @tag n'est pas disponible.");
  await field(lou, '@tag').fill('Lou 31');
  await button(lou, 'Enregistrer').tap();
  await expect(lou.getByTestId('connect-tag')).toContainText('@lou31');
});

test('someone already in the circle is said to be; the entry is by the invitation, and hidden on an older server', async ({ browser }) => {
  const server = new Server();
  server.shares.push({ owner_id: ANA, member_id: LOU, role: 'editor', scopes: ['stock'], notify: [], created_at: '2026-12-01T00:00:00Z' });
  server.available[LOU] = { token: TOKEN };
  const ana = await phone(browser, server, ANA);
  await ana.goto('circle/invite');
  await ana.getByTestId('connect-entry').getByRole('button').tap();
  await button(ana, 'Je partage mon espace').tap();
  await byTag(ana);
  await expect(ana.getByText("Lou est déjà dans votre cercle. Rien n'a changé.")).toBeVisible();
  await expect(button(ana, 'Demander à Lou')).toHaveCount(0);

  server.old = true;
  await ana.goto('circle');
  await expect(ana.getByTestId('circle-person')).toContainText('Lou');
  await ana.goto('circle/invite');
  await expect(button(ana, 'Annuler').or(button(ana, 'Retour')).first()).toBeVisible();
  await expect(ana.getByTestId('connect-entry')).toHaveCount(0);
  await ana.goto('connect');
  await expect(ana.getByText("Pas disponible pour l'instant. Invitez plutôt avec un lien.")).toBeVisible();
});

test('signed out: an account comes first', async ({ page }) => {
  await page.route(/supabase\.co/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  await page.goto(`connect?with=${TOKEN}`);
  await expect(page.getByText('il faut un compte à chacun')).toBeVisible();
});
