import { button, expect, field, test } from './fixtures';

const item = (id: string, name: string, qty: number, extra: object = {}) => ({ id, name, icon: 'cube', unit: 'u', qty, minQty: 2, leadDays: 7, createdAt: 1, type: 'other', ...extra });

test.beforeEach(async ({ page }) => {
  await page.addInitScript((items) => {
    if (!localStorage.getItem('remeed-v1')) localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
  }, [item('g', 'Glucose', 3, { box: { size: 10 } })]);
  // Open Food Facts, answered here: tests never leave the machine.
  await page.route('https://world.openfoodfacts.org/**', (route) =>
    route.request().url().includes('/3017620422003.json')
      ? route.fulfill({ json: { status: 1, product: { product_name_fr: 'Pâte à tartiner', brands: 'Nutella' } } })
      : route.fulfill({ json: { status: 0 } }),
  );
});

async function typeCode(page: import('@playwright/test').Page, code: string) {
  await field(page, 'Code').fill(code);
  await button(page, 'Utiliser ce code').tap();
}

test('stock: a scanned box is named, linked to an item, then found and restocked', async ({ page }) => {
  await page.goto('stock');
  await button(page, 'Scanner').tap();
  const sheet = page.getByTestId('scan-sheet');
  await typeCode(page, '3017620422003');
  await expect(sheet).toContainText('Nom trouvé sur Open Food Facts');
  await expect(field(page, 'Nom')).toHaveValue('Pâte à tartiner Nutella');

  // Not this one: an unknown code, linked to Glucose.
  await button(page, 'Scanner un autre').tap();
  await typeCode(page, '96385074');
  await expect(sheet).toContainText('Pas encore connu');
  await sheet.getByRole('button', { name: 'Glucose' }).tap();
  await expect(page.getByText('Code lié à Glucose')).toBeVisible();
  await expect(sheet).toContainText('En stock : 3 u');

  // Next time the scan finds it: a box of 10 goes in.
  await button(page, 'Scanner un autre').tap();
  await typeCode(page, '96385074');
  await button(page, '+ 10 u').tap();
  await expect(page.getByText('Glucose : ajouté au stock')).toBeVisible();
  // Back to scanning at once, for the next box.
  await typeCode(page, '96385074');
  await expect(sheet).toContainText('En stock : 13 u');
  await button(page, 'Ouvrir').tap();
  await expect(page.getByTestId('item-codes')).toContainText('96385074');
});

test('a list: scanned things go on it, and a name given once is remembered', async ({ page }) => {
  await page.goto('plan?tab=lists');
  await page.getByRole('link', { name: /Courses/ }).tap();
  await button(page, 'Scanner un code-barres').tap();
  await typeCode(page, '3017620422003');
  await expect(field(page, 'Nom')).toHaveValue('Pâte à tartiner Nutella');
  await button(page, 'Ajouter à la liste').tap();
  // Straight back to scanning the next one.
  await typeCode(page, '40084015');
  await expect(page.getByTestId('scan-sheet')).toContainText('Pas encore connu');
  await field(page, 'Nom').fill('Lessive maison');
  await button(page, 'Ajouter à la liste').tap();
  await button(page, 'Fermer').last().tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('list-entry')).toContainText(['Pâte à tartiner Nutella', 'Lessive maison']) // by aisle;

  await button(page, 'Scanner un code-barres').tap();
  await typeCode(page, '40084015');
  await expect(field(page, 'Nom')).toHaveValue('Lessive maison');
});
