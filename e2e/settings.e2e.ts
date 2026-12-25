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
  await page.goto('settings/data');
  const download = page.waitForEvent('download');
  await button(page, 'Exporter mes données').tap();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^remeed.*\.json$/);
  expect(await readFile(await file.path(), 'utf8'), browserName).toContain('remeed-diabetes');
  await expect(page.getByText(/Dernier export/)).toBeVisible();
});

test('erasing asks first, and only erases once confirmed', async ({ page }) => {
  await page.goto('settings/data');
  let asked = '';
  page.once('dialog', (d) => {
    asked = d.message();
    void d.dismiss();
  });
  await button(page, 'Effacer toutes les données').tap();
  expect(asked).toContain('Effacer toutes les données');
  await page.goto('./');
  await expect(page.getByTestId('last-glucose')).toHaveText('180');

  await page.goto('settings/data');
  page.once('dialog', (d) => void d.accept());
  const reloaded = page.waitForEvent('load');
  await button(page, 'Effacer toutes les données').tap();
  await reloaded;
  await page.goto('./');
  await expect(page.getByText('Saisir une première mesure')).toBeVisible();
});

test('Réglages is a short menu that fits the screen, and each row opens its page', async ({ page }) => {
  // The installed app on an iPhone 15: no browser bars.
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto('settings');
  const menu = page.getByTestId('settings-menu');
  // The last row is at most a short scroll away.
  const last = menu.getByRole('link', { name: /^Mes données/ });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(menu.getByRole('link', { name: 'Diabète, mg/dL · Stylos' })).toBeVisible();

  await menu.getByRole('link', { name: 'Apparence, Auto · Français' }).tap();
  await expect(page).toHaveURL(/\/settings\/look$/);
  await button(page, 'Sombre').tap();
  await button(page, 'Retour').tap();
  await expect(menu.getByRole('link', { name: 'Apparence, Sombre · Français' })).toBeVisible();

  // What needs the account leads to it, and back.
  await menu.getByRole('link', { name: /^Cercle et ma couleur/ }).tap();
  await button(page, 'Se connecter').tap();
  await expect(field(page, 'E-mail')).toBeVisible();
  await button(page, 'Retour').tap();
  await expect(page.getByTestId('my-color')).toBeVisible();

  // A page opened by its address goes back to the menu; an unknown one says so.
  await page.goto('settings/data');
  await button(page, 'Retour').tap();
  await expect(menu).toBeVisible();
  await page.goto('settings/nope');
  await expect(page.getByText("Cette page des réglages n'existe pas.")).toBeVisible();
});

test.describe('on a phone in dark mode', () => {
  test.use({ colorScheme: 'dark' });
  // R057: nothing chosen, the app is as the phone is.
  test('the app starts dark, and light stays a choice', async ({ page }) => {
    const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.goto('settings/look');
    await expect(button(page, 'Auto')).toHaveAttribute('aria-pressed', 'true');
    // The app's own colours, never white (the installed iPhone app paints its status bar with them).
    await expect.poll(bg).toBe('rgb(11, 14, 28)');
    await button(page, 'Clair').tap();
    await expect.poll(bg).toBe('rgb(246, 244, 239)');
    await page.reload();
    await expect(button(page, 'Clair')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(bg).toBe('rgb(246, 244, 239)');
  });
});
