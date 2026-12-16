import { button, expect, tab, test } from './fixtures';

test('empty screens render on a first visit', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('Saisir une première mesure')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tout va bien.' })).toBeVisible();
  await expect(button(page, 'Ajouter un premier article')).toBeVisible();

  await tab(page, 'Stock').tap();
  await expect(page.getByRole('heading', { name: 'Stock' })).toBeVisible();
  await expect(page.getByText('Aucun article.')).toBeVisible();

  await tab(page, 'Rappels').tap();
  await expect(page.getByRole('heading', { name: 'Rappels' })).toBeVisible();
  await expect(page.getByText('Suggestions')).toBeVisible();

  await tab(page, 'Suivi').tap();
  await expect(page.getByRole('heading', { name: 'Suivi' })).toBeVisible();
  await expect(page.getByText('Saisir une première mesure')).toBeVisible();
});

test('a deep link loads the app under /remeed/', async ({ page }) => {
  await page.goto('stock');
  await expect(page.getByRole('heading', { name: 'Stock' })).toBeVisible();
});
