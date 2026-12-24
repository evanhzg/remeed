import type { Page } from '@playwright/test';
import { button, expect, field, tab, test } from './fixtures';

// 10:00 in Paris, so "today" doesn't change in the middle of a test.
test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-12T09:00:00Z') }));

const save = (page: Page) => button(page, 'Enregistrer').tap();
// The centre + opens the quick-add sheet; Glycémie opens a new entry.
async function openLog(page: Page) {
  await button(page, 'Ajout rapide').tap();
  // The sheet slides up: a tap that lands while it still moves is lost, or falls beside and closes it. Try again then.
  const tile = page.getByTestId('quick-add').getByRole('button', { name: 'Glycémie', exact: true });
  await expect(async () => {
    if (await tile.isVisible()) await tile.tap({ timeout: 2000 });
    else if (!(await field(page, 'Glycémie (mg/dL)').isVisible())) await button(page, 'Ajout rapide').tap({ timeout: 2000 });
    await expect(field(page, 'Glycémie (mg/dL)')).toBeVisible({ timeout: 2000 });
  }).toPass();
}

async function logThree(page: Page) {
  await page.goto('./');
  await openLog(page);
  await field(page, 'Glycémie (mg/dL)').fill('142');
  await button(page, 'Repas').tap();
  await field(page, 'Glucides (g)').fill('45');
  await button(page, 'Insuline').tap();
  await field(page, 'Insuline (U)').fill('5');
  await button(page, 'Rapide').tap();
  await save(page);
  await expect(page.getByText('Dernière rapide')).toBeVisible();

  await page.goto('log?insulin=basal');
  await field(page, 'Insuline (U)').fill('18');
  await save(page);
}

test('glucose, rapid with carbs and basal show on Today and Suivi, then edit and delete', async ({ page }) => {
  await logThree(page);

  await page.goto('./');
  await expect(page.getByTestId('last-glucose')).toHaveText('142');
  await expect(page.getByText("Lente aujourd'hui")).toBeVisible();
  await expect(page.getByText('18 U', { exact: true })).toBeVisible();
  await expect(page.getByText('Rapide 5 U · Lente 18 U · 45 g')).toBeVisible();

  await tab(page, 'Suivi').tap();
  await button(page, 'Journal').tap();
  const rows = (value: string) => page.getByRole('button', { name: new RegExp(`\\d\\d:\\d\\d.*${value}$`) });
  for (const value of ['142 mg/dL', '45 g', '5 U', '18 U']) await expect(rows(` ?${value}`).first()).toBeVisible();

  await expect(page.getByText('Mardi 12 janvier', { exact: true })).toBeVisible();

  // Edit the glucose reading.
  await rows('142 mg/dL').tap();
  await expect(page.getByRole('heading', { name: 'Modifier' })).toBeVisible();
  await field(page, 'Glycémie (mg/dL)').fill('150');
  await save(page);
  await expect(rows('150 mg/dL')).toBeVisible();
  await expect(rows('142 mg/dL')).toHaveCount(0);

  // Delete the carbs: a second tap confirms.
  await rows('45 g').tap();
  await button(page, 'Supprimer').tap();
  await button(page, 'Toucher encore pour supprimer').tap();
  await expect(page.getByRole('heading', { name: 'Suivi' })).toBeVisible();
  await expect(rows('45 g')).toHaveCount(0);
});

test('logged data is still there after a reload', async ({ page }) => {
  await logThree(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('remeed-diabetes'))).toContain('"basal"');
  await page.reload();
  await page.goto('./');
  await expect(page.getByTestId('last-glucose')).toHaveText('142');
  await expect(page.getByText('18 U', { exact: true })).toBeVisible();
});

test('a low reading shows the recheck card with its countdown', async ({ page }) => {
  await page.goto('./');
  await openLog(page);
  await field(page, 'Glycémie (mg/dL)').fill('60');
  await save(page);
  await expect(page.getByText('Hypoglycémie')).toBeVisible();
  await expect(page.getByText('Rappel, pas un avis médical.').last()).toBeVisible();
  await button(page, 'OK').tap();

  await expect(page.getByText(/Recontrôle dans 1[45]:\d\d/)).toBeVisible();
  await page.clock.fastForward('10:00');
  await expect(page.getByText(/Recontrôle dans [45]:\d\d/)).toBeVisible();
  await page.clock.fastForward('06:00');
  await expect(page.getByText('Recontrôlez votre glycémie')).toBeVisible();
  await button(page, 'Ignorer').tap();
  await expect(page.getByText('Recontrôlez votre glycémie')).toHaveCount(0);
});
