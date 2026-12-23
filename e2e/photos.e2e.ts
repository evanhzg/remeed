import { expect, type Page, test } from '@playwright/test';
import { AGREED, CONSENT_STATE } from './agreed';

// Photos in a chat, signed in against a pretend Supabase (like account.e2e.ts).

const A = '00000000-0000-4000-8000-00000000000a';
const SESSION_KEY = 'sb-fjhieonjifrtlmqpxpay-auth-token';
const SECRET = 'GPS-48.8566N-2.3522E';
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

/** Supabase as far as the chat needs it: messages, photos, follows. */
async function server(page: Page) {
  const messages: Msg[] = [];
  const photos = new Map<string, { data: string; width: number; height: number }>();
  const sent: { p_data: string; p_width: number; p_height: number; p_body: string }[] = [];
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/rest/v1/rpc/send_photo') {
      const p = req.postDataJSON();
      sent.push(p);
      const id = `00000000-0000-4000-8000-${String(messages.length + 1).padStart(12, '0')}`;
      messages.push({ id, owner_id: p.p_owner, thread: p.p_thread, author_id: A, body: p.p_body, remind_at: null, created_at: new Date().toISOString(), photo: true });
      photos.set(id, { data: p.p_data, width: p.p_width, height: p.p_height });
      return json(id);
    }
    if (url.pathname === CONSENT_STATE) return json(AGREED);
    if (url.pathname === '/rest/v1/messages' && req.method() === 'GET') return json(messages);
    if (url.pathname === '/rest/v1/message_photos') {
      const p = photos.get(url.searchParams.get('message_id')!.replace('eq.', ''));
      const one = (req.headers().accept ?? '').includes('vnd.pgrst.object');
      return one ? (p ? json(p) : json({ code: 'PGRST116' }, 406)) : json(p ? [p] : []);
    }
    return json([], req.method() === 'GET' ? 200 : 201);
  });
  return { sent, messages };
}

/** A 2000×1500 JPEG carrying a made-up location in its metadata. */
async function photoFile(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 2000;
    c.height = 1500;
    const x = c.getContext('2d')!;
    x.fillStyle = '#2a7';
    x.fillRect(0, 0, 2000, 1500);
    x.fillStyle = '#fff';
    x.fillRect(200, 200, 600, 400);
    return c.toDataURL('image/jpeg', 0.9);
  });
  const jpeg = Buffer.from(url.split(',')[1], 'base64');
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), Buffer.from(SECRET)]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]), payload]);
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}

test('a photo is made small, loses its metadata, is sent and shown', async ({ page }) => {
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
  const { sent } = await server(page);
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}&title=Pharmacie`);
  await expect(page.getByTestId('thread-empty')).toBeVisible();
  const file = await photoFile(page);
  expect(file.includes(SECRET)).toBe(true);

  const send = page.getByRole('button', { name: 'Envoyer', exact: true });
  await expect(send).toBeDisabled();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ajouter une photo', exact: true }).click();
  await (await chooser).setFiles({ name: 'IMG_0001.jpg', mimeType: 'image/jpeg', buffer: file });
  await expect(page.getByTestId('photo-preview')).toBeVisible();
  // A photo alone can go.
  await expect(send).toBeEnabled();
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('La boîte de Novorapid');
  await send.click();

  await expect(page.getByTestId('message')).toHaveCount(1);
  await expect(page.getByTestId('photo-preview')).toHaveCount(0);
  expect(sent).toHaveLength(1);
  const out = sent[0];
  expect([out.p_width, out.p_height]).toEqual([1280, 960]);
  expect(out.p_body).toBe('La boîte de Novorapid');
  const bytes = Buffer.from(out.p_data, 'base64');
  expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  expect(bytes.includes(SECRET)).toBe(false);
  expect(out.p_data.length).toBeLessThan(700_000);

  await expect(page.getByTestId('message')).toContainText('La boîte de Novorapid');
  await page.getByTestId('message-photo').click();
  await expect(page.getByTestId('photo-full')).toBeVisible();
  await page.getByRole('button', { name: 'Fermer' }).last().click();
  await expect(page.getByTestId('photo-full')).toHaveCount(0);
});

test('a file that is not a picture is refused with a word', async ({ page }) => {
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
  const { sent } = await server(page);
  await page.goto(`thread/${encodeURIComponent('reminder:r1')}?owner=${A}`);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ajouter une photo', exact: true }).click();
  await (await chooser).setFiles({ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') });
  await expect(page.getByText('Cette image ne peut pas être lue')).toBeVisible();
  await expect(page.getByTestId('photo-preview')).toHaveCount(0);
  expect(sent).toHaveLength(0);
});
