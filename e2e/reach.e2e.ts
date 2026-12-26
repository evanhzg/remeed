import type { Page } from '@playwright/test';
import { button, expect, tab, test } from './fixtures';

/** Wide screens, long histories and slow networks (R050, R051, R100, R107, R111). */

const stock = (page: Page, items: object[], moves: object[] = []) =>
  page.addInitScript(
    ([items, moves]) => {
      if (!localStorage.getItem('remeed-v1')) localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves }, version: 1 }));
    },
    [items, moves],
  );

const pills = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Boîte ${i + 1}`, type: 'other', icon: 'cube-outline', unit: 'cp', qty: 30, minQty: 2, leadDays: 0, usagePerDay: 1, createdAt: 1 }));

/** How many cards the first row of the list holds, and how much of the page's width that row covers. */
async function firstRow(page: Page) {
  const boxes = await Promise.all((await page.getByTestId('item-card').all()).map((c) => c.boundingBox()));
  const row = boxes.filter((b) => Math.abs(b!.y - boxes[0]!.y) < 4).map((b) => b!);
  const width = page.viewportSize()!.width;
  return { cards: row.length, covered: (Math.max(...row.map((b) => b.x + b.width)) - Math.min(...row.map((b) => b.x))) / (width - 232) };
}

test('Stock fills the width beside the sidebar, at every computer size (R050)', async ({ page }) => {
  await stock(page, pills(6));
  for (const [width, cards] of [[900, 2], [960, 2], [1000, 2], [1040, 2], [1100, 2], [1920, 3]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('stock');
    await expect(page.getByTestId('item-card')).toHaveCount(6);
    const row = await firstRow(page);
    expect(row.cards, `${width} px`).toBe(cards);
    // The column stops at 1400 px on the largest windows.
    expect(row.covered, `${width} px`).toBeGreaterThan(width > 1600 ? 0.75 : 0.85);
    // The last column ends where the list does.
    const grid = (await page.getByTestId('card-grid').first().boundingBox())!;
    const last = (await page.getByTestId('item-card').nth(cards - 1).boundingBox())!;
    expect(Math.abs(grid.x + grid.width - (last.x + last.width)), `${width} px`).toBeLessThan(1.5);
  }
});

test('a large window shows Today in two columns, and keeps the chosen day beside the month (R050)', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript(() => localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: [{ id: 'g', kind: 'glucose', at: new Date().toISOString(), value: 120 }] }, version: 0 })));
  await stock(page, pills(2));
  await page.goto('./');
  const columns = page.getByTestId('today-columns');
  await expect(columns).toBeVisible();
  const [left, right] = await Promise.all([0, 1].map((i) => columns.locator(':scope > *').nth(i).boundingBox()));
  expect(right!.x).toBeGreaterThan(left!.x + left!.width);
  await page.goto('plan?tab=calendar');
  const month = (await page.getByTestId('calendar-month').boundingBox())!;
  const day = (await page.getByTestId('calendar-day').first().boundingBox())!;
  expect(day.x).toBeGreaterThan(month.x + month.width);
  // Back to an ordinary window: one column again.
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('./');
  await expect(page.getByTestId('glucose-panel')).toBeVisible();
  await expect(columns).toHaveCount(0);
});

test('without diabetes a large window keeps Today in one column, with no empty half (R050)', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  // The fixtures' person has diabetes: not this one.
  await page.addInitScript(() => localStorage.setItem('remeed-care', JSON.stringify({ state: { care: { conditions: [], measures: [], custom: [] }, tracks: [] }, version: 0 })));
  await stock(page, pills(2));
  await page.goto('./');
  await expect(button(page, 'Modifier cette page')).toBeVisible();
  await expect(page.getByTestId('today-columns')).toHaveCount(0);
});

test('a line of history from another year says the whole year (R051)', async ({ page }) => {
  const year = new Date().getFullYear() - 1;
  await stock(page, pills(1), [{ id: 'm', itemId: 'p0', delta: -1, reason: 'use', at: new Date(year, 2, 12, 14, 5).getTime() }]);
  await page.goto('item/p0');
  await expect(page.getByTestId('move')).toContainText(`12 mars ${year}`);
});

test("an item's history goes back to its first line, and says what each one was (R051)", async ({ page }) => {
  const at = Date.now();
  const moves = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, itemId: 'p0', delta: i % 10 ? -1 : 30, reason: i % 10 ? 'use' : 'restock', at: at - i * 86_400_000 }));
  await stock(page, pills(1), moves);
  await page.goto('item/p0');
  const lines = page.getByTestId('move');
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(0)).toContainText('Ajouté');
  await expect(lines.nth(1)).toContainText('Utilisé');
  await button(page, 'Voir 20 de plus sur 37').tap();
  await expect(lines).toHaveCount(23);
  await button(page, 'Voir les 17 autres').tap();
  await expect(lines).toHaveCount(40);
  await button(page, 'Voir moins').tap();
  await expect(lines).toHaveCount(3);
});

test('a tablet writes the titles in the month, a phone keeps its dots (R111)', async ({ page }) => {
  await page.addInitScript(() => {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const reminders = ['Cardiologue', 'Podologue', 'Ophtalmo'].map((title, i) => ({ id: `a${i}`, kind: 'appointment', title, at: new Date(`${day}T1${i}:00:00`).toISOString(), enabled: true }));
    localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders, dismissed: [] }, version: 1 }));
  });
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('plan?tab=calendar');
  const titles = page.getByTestId('calendar-month').getByTestId('cell-title');
  await expect(titles).toHaveText(['Cardiologue', 'Podologue']);
  await expect(page.getByTestId('calendar-month')).toContainText('+1');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(titles).toHaveCount(0);
});

test('a month cell shows the appointment before what runs out, each by its name (R111)', async ({ page }) => {
  await stock(page, pills(2).map((p) => ({ ...p, qty: 0 })));
  await page.addInitScript(() => {
    const d = new Date();
    d.setHours(23, 0, 0, 0);
    const reminders = [{ id: 'a', kind: 'appointment', title: 'Cardiologue', at: d.toISOString(), enabled: true }];
    localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders, dismissed: [] }, version: 1 }));
  });
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('plan?tab=calendar');
  await expect(page.getByTestId('calendar-month').getByTestId('cell-title')).toHaveText(['Cardiologue', 'Fin : Boîte 1']);
});

test('a change and a run-out of the same item read differently in a month cell (R111)', async ({ page }) => {
  await stock(page, [{ ...pills(1)[0], name: 'Libre 3', qty: 0, changeEveryDays: 14, lastChangedAt: Date.now() - 14 * 86_400_000 }]);
  await page.addInitScript(() => {
    const d = new Date();
    d.setHours(23, 0, 0, 0);
    const reminders = [{ id: 'c', kind: 'change', title: 'Capteur', itemId: 'p0', at: d.toISOString(), everyDays: 14, enabled: true }];
    localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders, dismissed: [] }, version: 1 }));
  });
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('plan?tab=calendar');
  const today = page.getByTestId('calendar-month').locator('[aria-pressed="true"]');
  await expect(today.getByTestId('cell-title')).toHaveText(['Fin : Libre 3', 'Libre 3']);
});

test('the glucose chart never prints one time over another (R107)', async ({ page }) => {
  await page.addInitScript(() => {
    const entries = [1, 5, 11, 17, 23].map((h) => ({ id: `g${h}`, kind: 'glucose', at: new Date(Date.now() - h * 3_600_000).toISOString(), value: 100 + h }));
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries }, version: 0 }));
  });
  // With the usual text and the largest one (Réglages > Apparence).
  for (const [width, text] of [[260, 'normal'], [320, 'normal'], [390, 'normal'], [280, 'larger'], [379, 'larger']] as const) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('./');
    await page.evaluate((text) => localStorage.setItem('remeed-text-size', text), text);
    await page.reload();
    const times = page.getByTestId('chart-time');
    await expect(times.last()).toHaveText('Maintenant');
    const boxes = await Promise.all((await times.all()).map((t) => t.boundingBox()));
    boxes.slice(1).forEach((b, i) => expect(b!.x, `${width} px, ${text}`).toBeGreaterThan(boxes[i]!.x + boxes[i]!.width));
  }
});

test('the first screen asks only for the small web fonts (R100)', async ({ page }) => {
  const fonts: string[] = [];
  page.on('request', (r) => /\.(ttf|otf|woff2?)($|\?)/.test(r.url()) && fonts.push(r.url()));
  await page.goto('./');
  await page.waitForFunction(() => ['Inter_400Regular', 'Inter_500Medium', 'Inter_600SemiBold', 'ionicons'].every((f) => document.fonts.check(`16px ${f}`)));
  await page.waitForLoadState('networkidle');
  expect(fonts.filter((url) => !/\.woff2($|\?)/.test(url))).toEqual([]);
  // Text is never left invisible while its font is on the way.
  const shows = await page.evaluate(() => [...document.fonts].filter((f) => /^"?(Inter|Outfit|JetBrainsMono)_/.test(f.family)).map((f) => f.display));
  expect(shows.length).toBeGreaterThan(0);
  expect(shows.filter((d) => d !== 'swap')).toEqual([]);
  // Ionicons (160 KB) and the text ones. Before: 1.8 MB of TTF, 880 KB once compressed.
  const bytes = await Promise.all(fonts.map((url) => page.request.get(url).then(async (r) => (await r.body()).length)));
  expect(bytes.reduce((n, b) => n + b, 0)).toBeLessThan(420_000);
});

test('with no reader on the device and no way to get it, the scan says so (R100)', async ({ page }) => {
  // As nginx answers for a file that isn't there.
  await page.route('**/zxing_reader.wasm', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' }));
  await page.addInitScript(() => delete (window as { BarcodeDetector?: unknown }).BarcodeDetector);
  await page.goto('stock');
  await button(page, 'Scanner').tap();
  await expect(page.getByTestId('scan-sheet')).toContainText("Le lecteur de codes-barres n'est pas encore sur cet appareil");
  // Typing the code still works.
  await expect(page.getByTestId('scan-sheet').getByRole('textbox', { name: 'Code' })).toBeVisible();
  await expect(tab(page, 'Stock')).toBeAttached();
});

test.describe('with the service worker', () => {
  test.use({ serviceWorkers: 'allow' });
  // WebKit with a service worker stalls Playwright itself (a fault of the tool).
  test.skip(({ browserName }) => browserName === 'webkit');

  test('Stock keeps the barcode reader for a scan with no network (R100)', async ({ page, context }) => {
    test.slow();
    await page.addInitScript(() => delete (window as { BarcodeDetector?: unknown }).BarcodeDetector);
    await page.goto('stock');
    const kept = () => page.evaluate(async () => !!(await caches.match('/zxing_reader.wasm')));
    await expect.poll(kept, { timeout: 30_000 }).toBe(true);
    await context.setOffline(true);
    expect(await page.evaluate(() => fetch('/zxing_reader.wasm').then((r) => r.arrayBuffer()).then((b) => b.byteLength))).toBeGreaterThan(500_000);
    await context.setOffline(false);
  });
});
