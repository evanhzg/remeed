import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

// The testers' own steps, one test per finding of the medical safety and privacy review.
test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-12T09:00:00Z') })); // 10:00 in Paris

type Seed = { value: number; min: number; id?: string };
const calculator = { enabled: true, acknowledged: true, blockIcr: {}, blockStarts: { morning: 5, noon: 11, evening: 17, night: 22 }, icr: 10, isf: 50, target: 110, actionHours: 4, step: 0.5, maxBolus: 15, updatedAt: '2027-01-01T09:00:00.000Z' };

/** A diabetes log with the calculator on; glucose readings `min` minutes old. */
const seed = (page: Page, readings: Seed[] = [], bolus: object = calculator) =>
  page.addInitScript(
    ([list, b]) => {
      if (localStorage.getItem('remeed-diabetes')) return;
      const entries = (list as Seed[]).map((r, i) => ({ id: r.id ?? `g${i}`, kind: 'glucose', value: r.value, at: new Date(Date.parse('2027-01-12T09:00:00Z') - r.min * 60_000).toISOString() }));
      localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries, bolus: b }, version: 0 }));
    },
    [readings, bolus] as const,
  );

test('B10-01: no meal dose is suggested just after a logged low', async ({ page }) => {
  await seed(page, [{ value: 48, min: 5 }]);
  await page.goto('log');
  await field(page, 'Glucides (g)').fill('60');
  await expect(page.getByText('Pas de suggestion', { exact: true })).toBeVisible();
  await expect(page.getByText('Glycémie basse à 09:55 (48 mg/dL) : pas de suggestion pendant 1 heure.', { exact: false })).toBeVisible();
  await expect(button(page, 'Utiliser')).toHaveCount(0);
  // Retyping a normal value doesn't bring it back within the hour.
  await field(page, 'Glycémie (mg/dL)').fill('130');
  await expect(button(page, 'Utiliser')).toHaveCount(0);
});

test('a suggestion cut by the maximum bolus says so and asks twice', async ({ page }) => {
  await seed(page);
  await page.goto('log');
  await field(page, 'Glucides (g)').fill('300');
  await expect(page.getByText('Le calcul donne 30 U, plus que votre bolus maximum : limité à 15 U.', { exact: false })).toBeVisible();
  await button(page, 'Utiliser').tap();
  await expect(field(page, 'Insuline (U)')).toHaveValue('');
  await button(page, 'Toucher encore : 15 U, votre maximum').tap();
  await expect(field(page, 'Insuline (U)')).toHaveValue('15');
});

test('B10-07: an 80 U rapid dose is read back before it is saved', async ({ page }) => {
  await seed(page);
  await page.goto('log');
  await field(page, 'Insuline (U)').fill('80');
  await button(page, 'Rapide').tap();
  await button(page, 'Enregistrer').tap();
  const ask = page.getByTestId('confirm-dose');
  await expect(ask).toContainText('80 U d’insuline rapide ?');
  await expect(ask).toContainText('bolus maximum (15 U)');
  await button(page, 'Changer la dose').tap();
  await expect(field(page, 'Insuline (U)')).toHaveValue('80');
  expect(await page.evaluate(() => localStorage.getItem('remeed-diabetes'))).not.toContain('"value":80');
  await button(page, 'Enregistrer').tap();
  await button(page, 'Oui, enregistrer 80 U').tap();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('remeed-diabetes'))).toContain('"value":80');
});

test('B10-07: a link with save=1 asks too', async ({ page }) => {
  await seed(page);
  await page.goto('log?insulin=80&type=rapid&save=1');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('confirm-dose')).toBeVisible();
});

test('B10-08: a very low reading says what to do if they cannot swallow', async ({ page }) => {
  await seed(page);
  await page.goto('log');
  await field(page, 'Glycémie (mg/dL)').fill('48');
  await button(page, 'Enregistrer').tap();
  const more = page.getByTestId('escalation');
  await expect(more).toContainText('glucagon');
  await expect(button(page, 'Appeler le 15')).toBeVisible();
  await expect(button(page, 'Appeler le 112')).toBeVisible();
  await button(page, 'OK').tap();
  await expect(more).toContainText('Hypoglycémie sévère');
});

test('B10-08: a very high reading speaks of ketones and the doctor', async ({ page }) => {
  await seed(page);
  await page.goto('log');
  await field(page, 'Glycémie (mg/dL)').fill('480');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('escalation')).toContainText('cétones');
  await expect(page.getByTestId('escalation')).toContainText('médecin');
  await button(page, 'OK').tap();
  await expect(page.getByTestId('escalation')).toContainText('Glycémie très haute');
});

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
