/// <reference types="node" />
import { readFile } from 'node:fs/promises';
import { button, expect, field, tab, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('log');
  await field(page, 'Glycémie (mg/dL)').fill('180');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('last-glucose')).toHaveText('180');
});

test('the glucose unit switches to mmol/L and back', async ({ page }) => {
  const choose = async (unit: string) => {
    await tab(page, 'Suivi').tap();
    await button(page, 'Réglages diabète').tap();
    await button(page, unit).tap();
    await button(page, 'Enregistrer').tap();
    await tab(page, "Aujourd'hui").tap();
  };
  await choose('mmol/L');
  await expect(page.getByTestId('last-glucose')).toHaveText('10,0');
  await choose('mg/dL');
  await expect(page.getByTestId('last-glucose')).toHaveText('180');
});

test('export downloads a backup file', async ({ page, browserName }) => {
  // Real iPhones share the file instead; headless browsers can't show a share sheet.
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  await page.goto('settings');
  const download = page.waitForEvent('download');
  await button(page, 'Exporter mes données').tap();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^remeed.*\.json$/);
  expect(await readFile(await file.path(), 'utf8'), browserName).toContain('remeed-diabetes');
  await expect(page.getByText(/Dernier export/)).toBeVisible();
});

test('erasing asks first, and only erases once confirmed', async ({ page }) => {
  await page.goto('settings');
  let asked = '';
  page.once('dialog', (d) => {
    asked = d.message();
    void d.dismiss();
  });
  await button(page, 'Effacer toutes les données').tap();
  expect(asked).toContain('Effacer toutes les données');
  await page.goto('./');
  await expect(page.getByTestId('last-glucose')).toHaveText('180');

  await page.goto('settings');
  page.once('dialog', (d) => void d.accept());
  const reloaded = page.waitForEvent('load');
  await button(page, 'Effacer toutes les données').tap();
  await reloaded;
  await page.goto('./');
  await expect(page.getByText('Saisir une première mesure')).toBeVisible();
});
