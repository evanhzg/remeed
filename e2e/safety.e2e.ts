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

test('F-1: with a low limit of 50, a 52 still stops the suggestion and shows the hypo card', async ({ page }) => {
  await page.addInitScript(
    (b) => {
      if (localStorage.getItem('remeed-diabetes')) return;
      const settings = { unit: 'mg/dL', low: 50, high: 180, veryLow: 40, veryHigh: 250, rapidName: '', basalName: '' };
      localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: [], settings, bolus: b }, version: 0 }));
    },
    calculator,
  );
  await page.goto('log');
  await field(page, 'Glucides (g)').fill('60');
  await field(page, 'Glycémie (mg/dL)').fill('52');
  await expect(page.getByText('Pas de suggestion', { exact: true })).toBeVisible();
  await button(page, 'Enregistrer').tap();
  await expect(page.getByText('15 g de sucre rapide', { exact: false })).toBeVisible();
});

test('F-2: a suggested dose is asked about when a low is typed after "Utiliser"', async ({ page }) => {
  await seed(page);
  await page.goto('log');
  await field(page, 'Glucides (g)').fill('60');
  await button(page, 'Utiliser').tap();
  await field(page, 'Glycémie (mg/dL)').fill('48');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('confirm-dose')).toContainText('calculée avant une glycémie basse');
  expect(await page.evaluate(() => localStorage.getItem('remeed-diabetes'))).not.toContain('"insulin"');
  await button(page, 'Changer la dose').tap();
  await expect(field(page, 'Insuline (U)')).toHaveValue('6');
});

test('F-7: a low seen only by the sensor stops the suggestion', async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    const at = '2027-01-12T08:55:00.000Z';
    localStorage.setItem('remeed-cgm', JSON.stringify({ state: { cursor: null, readings: [{ id: `cl-${Date.parse(at)}`, at, value: 58 }], status: null }, version: 0 }));
  });
  await page.goto('log');
  await field(page, 'Glucides (g)').fill('60');
  await expect(page.getByText('Glycémie basse à 09:55 (58 mg/dL)', { exact: false })).toBeVisible();
  await expect(button(page, 'Utiliser')).toHaveCount(0);
});

test('F-11: the second tap on a capped dose is asked again when the carbs change', async ({ page }) => {
  await seed(page);
  await page.goto('log');
  await field(page, 'Glucides (g)').fill('300');
  await button(page, 'Utiliser').tap();
  await field(page, 'Glucides (g)').fill('200');
  await button(page, 'Utiliser').tap();
  await expect(field(page, 'Insuline (U)')).toHaveValue('');
});

test('F-10: editing a reading down to a very low value says what to do', async ({ page }) => {
  await seed(page, [{ value: 148, min: 10 }]);
  await page.goto('log?id=g0');
  await field(page, 'Glycémie (mg/dL)').fill('48');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('escalation')).toContainText('glucagon');
  await expect(page.getByText('15 g de sucre rapide', { exact: false })).toBeVisible();
  // The countdown starts from the reading's time, 10 minutes ago (F-15).
  expect(await page.evaluate(() => localStorage.getItem('remeed-diabetes'))).toContain('"recheckAt":"2027-01-12T09:05:00.000Z"');
});

test('F-7: the sick-day check escalates a very high reading', async ({ page }) => {
  await page.goto('sick');
  await button(page, 'Je suis malade : commencer').tap();
  await field(page, 'Glycémie (mg/dL)').fill('480');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('escalation')).toContainText('cétones');
});

test('F-14: a sensor low arriving after "Utiliser" is asked about on save', async ({ page }) => {
  await seed(page);
  // Dated 6 minutes ahead: not counted yet, it "arrives" when the clock is within 5 minutes of it.
  await page.addInitScript(() => {
    const at = '2027-01-12T09:06:00.000Z';
    localStorage.setItem('remeed-cgm', JSON.stringify({ state: { cursor: null, readings: [{ id: `cl-${Date.parse(at)}`, at, value: 58 }], status: null }, version: 0 }));
  });
  await page.goto('log');
  await field(page, 'Glucides (g)').fill('60');
  await button(page, 'Utiliser').tap();
  await page.clock.fastForward('02:00');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('confirm-dose')).toContainText('calculée avant une glycémie basse');
});
