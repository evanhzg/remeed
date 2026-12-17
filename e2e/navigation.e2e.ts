import { button, expect, field, tab, test } from './fixtures';

test('the tab bar marks the open tab and Plan replaces Rappels', async ({ page }) => {
  await page.goto('./');
  await expect(tab(page, "Aujourd'hui")).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Plan').tap();
  await expect(page).toHaveURL(/\/remeed\/plan$/);
  await expect(tab(page, 'Plan')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, "Aujourd'hui")).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByRole('tab', { name: 'Rappels' })).toHaveCount(0);
});

test('quick add opens a sheet whose actions land on the right form', async ({ page }) => {
  await page.goto('stock');
  const sheet = page.getByTestId('quick-add');

  await button(page, 'Ajout rapide').tap();
  await expect(sheet.getByRole('heading', { name: 'Ajouter' })).toBeVisible();
  for (const name of ['Glycémie', 'Insuline', 'Repas · glucides', 'Rappel', 'Rendez-vous', 'Article de stock', 'Pack', 'Élément de liste']) {
    await expect(sheet.getByRole('button', { name, exact: true })).toBeVisible();
  }
  // The × closes it without going anywhere.
  await sheet.getByRole('button', { name: 'Fermer', exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/remeed\/stock$/);

  // A meal focuses the carbs.
  await button(page, 'Ajout rapide').tap();
  await sheet.getByRole('button', { name: 'Repas · glucides', exact: true }).tap();
  await expect(page).toHaveURL(/\/remeed\/log\?focus=carbs$/);
  await expect(field(page, 'Glucides (g)')).toBeFocused();
  await button(page, 'Fermer').tap();
  await expect(page).toHaveURL(/\/remeed\/stock$/);

  // An appointment opens the appointment form.
  await button(page, 'Ajout rapide').tap();
  await sheet.getByRole('button', { name: 'Rendez-vous', exact: true }).tap();
  await expect(page.getByRole('heading', { name: 'Ajouter un rendez-vous' })).toBeVisible();
});

test('the basal deep link of notifications still focuses the units', async ({ page }) => {
  await page.goto('log?insulin=basal');
  await expect(field(page, 'Insuline (U)')).toBeFocused();
  await expect(button(page, 'Lente')).toHaveAttribute('aria-pressed', 'true');
});

test('the header reaches the settings', async ({ page }) => {
  await page.goto('follow');
  await button(page, 'Réglages').tap();
  await expect(page.getByRole('heading', { name: 'Réglages' })).toBeVisible();
  await button(page, 'Retour').tap();
  await expect(page.getByRole('heading', { name: 'Suivi' })).toBeVisible();
});
