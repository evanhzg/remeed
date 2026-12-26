import type { Page } from '@playwright/test';
import { button, expect, field, tab, test, CONFIRM_MS } from './fixtures';

const card = (page: Page, name: string) => page.getByTestId('item-card').filter({ hasText: name });

async function add(page: Page, type: RegExp, fill: () => Promise<void>) {
  await page.goto('add');
  await page.getByRole('button', { name: type }).tap();
  await fill();
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Retour')).toBeVisible(); // the new item's screen
}

test('add a sensor, an insulin and a medication, count them and change the sensor', async ({ page }) => {
  await add(page, /Capteur CGM/, async () => {
    await button(page, 'Dexcom G7').tap();
    await field(page, 'Quantité').fill('3');
  });
  await add(page, /Insuline Stylo/, async () => {
    await field(page, 'Nom').fill('NovoRapid');
    await field(page, /^Quantité/).fill('4');
  });
  await add(page, /Médicament/, async () => {
    await field(page, 'Nom').fill('Metformine');
    await field(page, 'Dose par prise').fill('1');
    await field(page, 'Heure').fill('08:00');
    await button(page, 'Ajouter').tap();
    await field(page, 'Heure').fill('20:00');
    await button(page, 'Ajouter').tap();
    await field(page, /^Quantité/).fill('30');
  });

  await page.goto('stock');
  await expect(card(page, 'Dexcom G7')).toContainText('Changer ');
  await expect(card(page, 'NovoRapid')).toContainText('stylos');
  await expect(card(page, 'Metformine')).toContainText('1 comprimé, 2 fois par jour');

  // Nothing to do about it: one line, with the stepper inside the card.
  const insulin = card(page, 'NovoRapid');
  const box = (await insulin.boundingBox())!;
  const plus = (await insulin.getByRole('button', { name: '+1' }).boundingBox())!;
  expect(plus.x + plus.width).toBeLessThanOrEqual(box.x + box.width);
  expect(plus.height).toBeGreaterThanOrEqual(40);
  await expect(insulin.getByRole('button', { name: 'En ouvrir un' })).toHaveCount(0);

  const pills = card(page, 'Metformine');
  await expect(pills).toContainText('30');
  await pills.getByRole('button', { name: '−1' }).tap();
  await expect(pills).toContainText('29');
  await pills.getByRole('button', { name: '+1' }).tap();
  await expect(pills).toContainText('30');

  const sensor = card(page, 'Dexcom G7');
  await expect(sensor.getByText('3', { exact: true })).toBeVisible();
  // Changing it is on its page, a tap away.
  await sensor.getByRole('link').tap();
  await button(page, 'Changé').tap();
  await page.goto('stock');
  await expect(sensor.getByText('2', { exact: true })).toBeVisible();

  // Stock is still there after a reload.
  await page.reload();
  await expect(sensor.getByText('2', { exact: true })).toBeVisible();
  await tab(page, "Aujourd’hui").tap();
  await expect(page.getByRole('heading', { name: /Tout va bien|Stock/ }).first()).toBeVisible();
});

test('deleting an item asks for a second tap', async ({ page }) => {
  await add(page, /Autre Tout le reste/, () => field(page, 'Nom').fill('Lingettes'));
  await button(page, 'Supprimer').tap();
  await page.waitForTimeout(CONFIRM_MS);
  await button(page, 'Toucher encore pour supprimer').tap();
  await page.goto('stock');
  await expect(page.getByText('Aucun article.')).toBeVisible();
});
