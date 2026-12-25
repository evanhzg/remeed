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
  await button(page, 'Détails').tap();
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

test('a medicine box: name, pack size and expiry are filled in, one tap adds it, and its code stays here', async ({ page }) => {
  const out: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost') && r.url().includes('3400935955838')) out.push(r.url());
  });
  await page.goto('stock');
  await button(page, 'Scanner').tap();
  const sheet = page.getByTestId('scan-sheet');
  await typeCode(page, '3400935955838');
  await expect(field(page, 'Nom')).toHaveValue('Doliprane 1000 mg');
  await expect(field(page, 'Quantité (comprimés)')).toHaveValue('8');
  await expect(sheet).toContainText('liste officielle des médicaments');
  await button(page, 'Ajouter au stock').tap();
  await expect(page.getByText('Doliprane 1000 mg : ajouté au stock')).toBeVisible();
  // The same box again: found, and a whole box goes in.
  await typeCode(page, '3400935955838');
  await expect(sheet).toContainText('En stock : 8 comprimés');
  await button(page, '+ 8 comprimés').tap();
  await typeCode(page, '3400935955838');
  await expect(sheet).toContainText('En stock : 16 comprimés');
  expect(out).toEqual([]);
  const item = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-v1')!).state.items.at(-1));
  expect(item).toMatchObject({ type: 'medication', unit: 'comprimés', qty: 16, box: { size: 8 }, codes: ['3400935955838'] });
  expect(item.usagePerDay).toBeUndefined();
});

test('an insulin box knows its kind and what a pen holds; another product is added with its brand', async ({ page }) => {
  await page.goto('stock');
  await button(page, 'Scanner').tap();
  await typeCode(page, '3400937722988');
  await expect(field(page, 'Quantité (stylos)')).toHaveValue('5');
  await button(page, 'Ajouter au stock').tap();
  await typeCode(page, '3017620422003');
  await expect(field(page, 'Quantité')).toHaveValue('1');
  await button(page, 'Ajouter au stock').tap();
  await expect(page.getByText('Pâte à tartiner Nutella : ajouté au stock')).toBeVisible();
  const items = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-v1')!).state.items.slice(-2));
  expect(items[0]).toMatchObject({ type: 'insulin', qty: 5, details: { kind: 'basal', format: 'pen', unitsPerContainer: 300 } });
  expect(items[1]).toMatchObject({ type: 'other', qty: 1, brand: 'Nutella' });
  await page.goto(`item/${items[0].id}`);
  await expect(page.getByRole('heading', { name: /Lantus Solostar/ }).first()).toBeVisible();
});

test("an item shows its expiry date, which can be removed", async ({ page }) => {
  await page.addInitScript((v) => localStorage.getItem('seeded') ?? (localStorage.setItem('remeed-v1', v), localStorage.setItem('seeded', '1')), JSON.stringify({ state: { items: [item('x', 'Doliprane', 8, { type: 'medication', details: {}, expiresAt: Date.UTC(2029, 4, 31, 12) /* midday: the same day in the test runner's time zone and the page's */ })], moves: [] }, version: 2 }));
  await page.goto('item/x');
  await expect(page.getByTestId('item-expiry')).toContainText('Expire le 31 mai 2029');
  await button(page, "Retirer la date d’expiration").tap();
  await expect(page.getByTestId('item-expiry')).toHaveCount(0);
});
