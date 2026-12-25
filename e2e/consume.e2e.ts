import { button, expect, tab, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-12T09:00:00Z') }); // 10:00 in Paris
  await page.addInitScript(() => {
    const item = (id: string, name: string, type: string, unit: string, qty: number, extra: object = {}) => ({ id, name, icon: 'cube', unit, qty, minQty: 2, leadDays: 7, createdAt: Date.now(), type, ...extra });
    if (!localStorage.getItem('remeed-v1')) {
      localStorage.setItem(
        'remeed-v1',
        JSON.stringify({
          state: {
            items: [
              item('m', 'Doliprane', 'medication', 'comprimés', 20, { minQty: 5, details: { dose: 1, doseUnit: 'comprimé', times: ['08:00'] }, usagePerDay: 1 }),
              item('s', 'Bandelettes', 'supply', 'pcs', 1),
            ],
            moves: [],
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'remeed-reminders',
        JSON.stringify({
          state: { reminders: [{ id: 'r1', kind: 'custom', title: 'Doliprane · 1 comprimé', time: '08:00', everyDays: 1, nextDue: '2027-01-12', enabled: true, itemId: 'm', uses: 1, preset: 'med:m:08:00' }], dismissed: [] },
          version: 1,
        }),
      );
    }
  });
});


test('marking an intake done takes it out of the stock, once, and can be undone', async ({ page }) => {
  await page.goto('');
  const row = page.getByTestId('reminder-row').filter({ hasText: 'Doliprane' });
  await row.getByRole('button', { name: 'Fait', exact: true }).tap();
  await expect(page.getByTestId('undo-toast')).toContainText(/Pris · −1 comprimé(?!s)/);

  await page.goto('item/m');
  await expect(page.getByText('19', { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId('intake')).toContainText('Pris');
  await expect(page.getByText('Rappel 08:00')).toBeVisible();

  // A routine done today offers "Pas encore pris" in Plan: the stock comes back.
  await page.goto('plan');
  await page.getByTestId('done-today').getByRole('button').first().tap();
  await page.getByTestId('done-row').filter({ hasText: 'Doliprane' }).getByRole('button', { name: 'Pas encore pris' }).tap();
  await page.goto('item/m');
  await expect(page.getByText('20', { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId('intake')).toContainText('En retard');
});

test('the toast undoes the intake', async ({ page }) => {
  await page.goto('');
  await page.getByTestId('reminder-row').filter({ hasText: 'Doliprane' }).getByRole('button', { name: 'Fait', exact: true }).tap();
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  await page.goto('item/m');
  await expect(page.getByText('20', { exact: true }).first()).toBeVisible();
});

test('low stock goes to the Pharmacie list; ticking it restocks', async ({ page }) => {
  await page.goto('');
  await expect(page.getByTestId('pharmacy-trip')).toContainText('Bandelettes');
  await button(page, 'Tout ajouter à la liste').tap();
  await tab(page, 'Plan').tap();
  await button(page, 'Listes').tap();
  await expect(page.getByTestId('list-card').filter({ hasText: 'Pharmacie' })).toBeVisible();
  await page.getByRole('link', { name: /Pharmacie/ }).tap();
  await expect(page.getByTestId('list-entry')).toContainText('Bandelettes');
  await page.getByRole('checkbox', { name: 'Bandelettes', exact: true }).tap();
  await button(page, /^\+1/).tap();
  await expect(page.getByText('✓ Ajouté au stock')).toBeVisible();
  await page.goto('item/s');
  await expect(page.getByText('2', { exact: true }).first()).toBeVisible();
});
