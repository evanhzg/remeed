import { button, expect, test } from './fixtures';

const item = (id: string, name: string, type: string, qty: number, createdAt: number, extra: object = {}) => ({
  id, name, icon: 'cube', unit: 'u', qty, minQty: 2, leadDays: 7, createdAt, type, ...extra,
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript((items) => {
    if (!localStorage.getItem('remeed-v1')) localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
  }, [
    item('a', 'Capteur Zeta', 'sensor', 9, 1),
    item('b', 'Aiguilles Beta', 'supply', 1, 3, { category: 'Voyage' }),
    item('c', 'Pilules Gamma', 'medication', 20, 2, { category: 'Voyage' }),
  ]);
});

const rows = (page: import('@playwright/test').Page) => page.getByTestId('stock-row');

test('the simple list shows everything, sorts, groups and remembers its choice', async ({ page }) => {
  await page.goto('stock');
  await expect(page.getByTestId('item-card')).toHaveCount(3);

  await button(page, 'Liste').tap();
  await expect(page.getByTestId('item-card')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(3);

  // Low stock first: Beta (1 left, minimum 2).
  await button(page, 'Stock bas').tap();
  await expect(rows(page).first()).toContainText('Aiguilles Beta');

  // Newest first: Beta (3), Gamma (2), Zeta (1).
  await button(page, 'Récents').tap();
  await expect(rows(page).nth(1)).toContainText('Pilules Gamma');
  await expect(rows(page).nth(2)).toContainText('Capteur Zeta');

  // Diabetes first, then the rest.
  await button(page, 'Diabète', ).first().tap();
  const groups = page.getByTestId('stock-group');
  await expect(groups).toHaveCount(2);
  await expect(groups.first()).toContainText('Capteur Zeta');

  // Your own categories, the uncategorised last.
  await button(page, 'Catégorie').tap();
  await expect(groups.first()).toContainText('Voyage');
  await expect(groups.first().getByTestId('stock-row')).toHaveCount(2);
  await expect(groups.last()).toContainText('Sans catégorie');

  // The choice survives a reload, and a row opens the item.
  await page.reload();
  await expect(rows(page)).toHaveCount(3);
  await rows(page).first().tap();
  await expect(page).toHaveURL(/\/remeed\/item\/a$|\/remeed\/item\/[bc]$/);

  // Back to cards.
  await page.goto('stock');
  await button(page, 'Cartes').tap();
  await expect(page.getByTestId('item-card')).toHaveCount(3);
});
