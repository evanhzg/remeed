import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

// The testers' own steps for the privacy, crisis line and figures findings (nothing here about doses).
test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-12T09:00:00Z') })); // 10:00 in Paris

/** A diabetes log with glucose readings `min` minutes old; written once, so that an erase stays erased. */
const seed = (page: Page, readings: { value: number; min: number }[] = []) =>
  page.addInitScript((list) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const entries = list.map((r, i) => ({ id: `g${i}`, kind: 'glucose', value: r.value, at: new Date(Date.parse('2027-01-12T09:00:00Z') - r.min * 60_000).toISOString() }));
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries }, version: 0 }));
  }, readings);

test('B1-06: two readings a minute apart show no arrow', async ({ page }) => {
  await seed(page, [{ value: 30, min: 1 }, { value: 110, min: 0 }]);
  await page.goto('./');
  await expect(page.getByTestId('last-glucose')).toHaveText('110');
  await expect(page.getByTestId('glucose-panel').getByText(/^(↑↑|↗|→|↘|↓↓)$/)).toHaveCount(0);
});

test('B1-07, B10-09: one finger-stick makes no GMI, variability or percentage', async ({ page }) => {
  await seed(page, [{ value: 95, min: 30 }]);
  await page.goto('follow');
  await expect(page.getByText('Données insuffisantes')).toBeVisible();
  await expect(page.getByText('1 mesure sur 1 dans la cible')).toBeVisible();
  await expect(page.getByText(/100\s%/)).toHaveCount(0);
  await page.goto('glucose-report');
  await expect(page.getByTestId('agp-figures').getByText('Données insuffisantes')).toHaveCount(2);
  await expect(page.getByTestId('agp-ranges')).toContainText('1 mesure sur 1 jour. Pourcentages à partir de 10 mesures.');
  await expect(page.getByTestId('agp-ranges').getByText('100 %', { exact: true })).toHaveCount(0);
});

test.describe('B8-09: in English, in France', () => {
  test.use({ locale: 'en-US' });
  test('the support plan offers 3114, 15 and 112', async ({ page }) => {
    await page.goto('support');
    for (const name of ['Call 3114', 'Call 15 (Samu)', 'Call 112']) await expect(button(page, name)).toBeVisible();
    await expect(button(page, 'Call 988')).toHaveCount(0);
  });
});

test('B9-01: "Erase all data" takes the prescription photos with it', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('remeed-prescriptions', JSON.stringify({ state: { list: [{ id: 'rx-1', name: 'Asthme', from: '2027-01-12', fills: 6, done: 0, every: 28, items: [] }] }, version: 0 }));
  });
  const photos = () =>
    page.evaluate(
      () =>
        new Promise<number>((done, fail) => {
          const req = indexedDB.open('remeed-photos', 1);
          req.onupgradeneeded = () => req.result.createObjectStore('rx');
          req.onerror = () => fail(req.error);
          req.onsuccess = () => {
            const n = req.result.transaction('rx').objectStore('rx').count();
            n.onsuccess = () => {
              req.result.close();
              done(n.result);
            };
          };
        }),
    );
  await page.goto('prescription?id=rx-1');
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 800;
    c.getContext('2d')!.fillRect(50, 50, 300, 40);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Prendre ou ajouter une photo').tap();
  await (await chooser).setFiles({ name: 'ordonnance.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') });
  await expect(page.getByTestId('rx-photo-thumb')).toBeVisible();
  await button(page, 'Enregistrer').tap();
  await expect(page).toHaveURL(/\/prescriptions$/);
  await expect.poll(photos).toBe(1);

  await page.goto('settings/data');
  page.on('dialog', (d) => d.accept());
  // Erasing reloads the app.
  const reloaded = page.waitForEvent('load');
  await button(page, 'Effacer toutes les données').tap();
  await reloaded;
  await expect.poll(photos).toBe(0);
});

test('F-3: "Erase all data" still erases the rest when the photo database fails, and says so', async ({ page }) => {
  await seed(page, [{ value: 120, min: 30 }]);
  await page.addInitScript(() => {
    // On the prototype: WebKit ignores a replacement set on the indexedDB object itself.
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name: string, version?: number) {
      if (name === 'remeed-photos') throw new Error('broken');
      return open.call(this, name, version);
    };
  });
  await page.goto('settings/data');
  const said: string[] = [];
  page.on('dialog', (d) => {
    said.push(d.message());
    void d.accept();
  });
  const reloaded = page.waitForEvent('load');
  await button(page, 'Effacer toutes les données').tap();
  await reloaded;
  expect(said.join(' ')).toContain('Tout n’a pas pu être effacé');
  expect(await page.evaluate(() => localStorage.getItem('remeed-diabetes') ?? '')).not.toContain('"value":120');
});

test('F-9: two readings make no bar and no percentage on the week page', async ({ page }) => {
  await seed(page, [{ value: 100, min: 60 }, { value: 110, min: 1500 }]);
  await page.goto('week');
  const glucose = page.getByTestId('week-glucose');
  await expect(glucose).toContainText('2 mesures sur 2 dans la cible');
  await expect(glucose.locator('[aria-label*="%"]')).toHaveCount(0);
});
