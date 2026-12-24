// What is typed is kept or refused with a reason: the testers' steps, replayed.
import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

const card = (page: Page, name: string) => page.getByTestId('item-card').filter({ hasText: name });
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-v1') ?? '{}').state.items as Record<string, any>[]);

async function open(page: Page, type: RegExp, name: string) {
  await page.goto('add');
  await page.getByRole('button', { name: type }).tap();
  await field(page, 'Nom').fill(name);
}

async function saveNew(page: Page) {
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Retour')).toBeVisible();
}

test('an EpiPen is not scheduled: no time is assumed, and as needed means no run-out (R001)', async ({ page }) => {
  await open(page, /Médicament/, 'EpiPen');
  await field(page, /^Quantité/).fill('2');
  await expect(button(page, '08:00  ✕')).toHaveCount(0);
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await button(page, 'Seulement au besoin').tap();
  await saveNew(page);

  const [item] = await stored(page);
  expect(item.details.times).toEqual([]);
  expect(item.usagePerDay).toBeUndefined();
  await page.goto('stock');
  await expect(card(page, 'EpiPen')).not.toContainText('jour');
  await expect(card(page, 'EpiPen')).not.toContainText('Stock bas');
});

test('a dose time typed as "8pm" is saved as 20:00, even if not added first (R003)', async ({ page }) => {
  await open(page, /Médicament/, 'Lantus cp');
  await field(page, 'Heure').fill('08:00');
  await button(page, 'Ajouter').tap();
  await field(page, 'Heure').fill('8pm');
  await field(page, /^Quantité/).fill('30');
  await saveNew(page);
  expect((await stored(page))[0].details.times).toEqual(['08:00', '20:00']);
});

test('an evening reminder typed "8:30 PM" rings at 20:30, and 25:99 is refused (R003)', async ({ page }) => {
  await page.goto('reminder');
  await field(page, 'Titre').fill('Insuline du soir');
  const time = field(page, 'Heure');
  await time.pressSequentially('25:99');
  await expect(time).toHaveValue('25:99');
  await expect(page.getByRole('alert')).toContainText('Heure non comprise');
  await expect(button(page, 'Enregistrer')).toBeDisabled();

  await time.fill('');
  await time.pressSequentially('8:30 PM');
  await expect(page.getByText('Enregistré : 20:30')).toBeVisible();
  await button(page, 'Enregistrer').tap();
  await expect(page.getByText("Aujourd'hui 20:30").first()).toBeVisible();
});

test('a dose in mg keeps a stock in tablets (R005)', async ({ page }) => {
  await open(page, /Médicament/, 'Doliprane');
  await field(page, 'Dose par prise').fill('500');
  await button(page, 'mg').tap();
  await expect(field(page, 'Unité du stock').or(field(page, 'Unité')).last()).toHaveValue('comprimés');
  await field(page, /^Dosage par unité/).fill('500');
  await field(page, 'Heure').fill('08:00');
  await button(page, 'Ajouter').tap();
  await field(page, 'Heure').fill('20:00');
  await field(page, 'Quantité (comprimés)').fill('120');
  await saveNew(page);
  await page.goto('stock');
  await expect(card(page, 'Doliprane')).toContainText('60 jours');
});

test('the add form keeps 2,5 and refuses -5, abc and huge numbers (R023)', async ({ page }) => {
  await open(page, /Autre Tout le reste/, 'Compresses');
  const qty = field(page, /^Quantité/);
  for (const bad of ['-5', 'abc', '999999999999999999999']) {
    await qty.fill(bad);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(button(page, 'Enregistrer')).toBeDisabled();
  }
  await qty.fill('2,5');
  await saveNew(page);
  expect((await stored(page))[0].qty).toBe(2.5);
});

test('"every 3.5 days" is refused with a way out, not scheduled every 4 (R025)', async ({ page }) => {
  await open(page, /Médicament/, 'Estradot');
  await field(page, 'Heure').fill('08:00');
  await field(page, /^Quantité/).fill('8');
  await saveNew(page);
  await button(page, 'Détails').tap();
  await field(page, 'Tous les (jours)').fill('3.5');
  await expect(page.getByRole('alert')).toContainText('Jours entiers seulement');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  expect((await stored(page))[0].details.everyDays).toBeUndefined();
});

test('insulin is used in units a day, and pens in stock are never "out" (R027)', async ({ page }) => {
  await open(page, /Insuline Stylo/, 'NovoRapid');
  await field(page, /^Quantité/).fill('5');
  await field(page, 'Unités par jour (U)').fill('30');
  await saveNew(page);
  await page.goto('stock');
  await expect(card(page, 'NovoRapid')).toContainText('50 jours');

  await card(page, 'NovoRapid').getByRole('link').tap();
  await button(page, 'Détails').tap();
  await expect(field(page, 'Unités par jour (U)')).toHaveValue('30');
  await field(page, 'Unités par jour (U)').fill('1000');
  await button(page, 'Enregistrer').tap();
  await field(page, 'Unités par jour (U)').fill('900');
  await field(page, 'Unités par contenant').fill('100');
  await button(page, 'Enregistrer').tap();
  await page.goto('stock');
  // 9 pens a day from 5: less than a day, not "out".
  await expect(card(page, 'NovoRapid')).toContainText('moins d’1 jour');
  await expect(card(page, 'NovoRapid')).not.toContainText('épuisé');
});

test('fixing a stock saved in mg drops the 1000 a day it was given (R005, B4-04)', async ({ page }) => {
  // What the earlier version saved: tablets counted as mg.
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-v1')) return;
    const item = { id: 'mg', type: 'medication', name: 'Doliprane', icon: 'medical', unit: 'mg', qty: 120, minQty: 7, usagePerDay: 1000, leadDays: 7, createdAt: Date.now(), details: { dose: 500, doseUnit: 'mg', times: ['08:00', '20:00'] } };
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [item], moves: [] }, version: 2 }));
  });
  await page.goto('item/mg');
  await button(page, 'Détails').tap();
  await field(page, 'Unité').fill('comprimés');
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  expect((await stored(page))[0].usagePerDay).toBeUndefined();
  await field(page, /^Dosage par unité/).fill('500');
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await stored(page))[0].usagePerDay).toBe(2);
});
