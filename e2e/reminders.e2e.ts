import type { Page } from '@playwright/test';
import { button, expect, field, tab, test } from './fixtures';

test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-12T09:00:00Z') })); // 10:00 in Paris

const row = (page: Page, name: string) => page.getByTestId('reminder-row').filter({ hasText: name });

test('a daily reminder and a timed appointment are grouped and can be done', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Ajouter un rappel').tap();
  await field(page, 'Titre').fill('Boire de l’eau');
  await field(page, 'Heure').fill('09:00');
  await button(page, 'Enregistrer').tap();

  await button(page, 'Ajouter un rendez-vous').last().tap();
  await button(page, 'Psychiatre').tap();
  await page.getByLabel('Date', { exact: true }).fill('2027-01-13');
  await page.getByLabel('Heure', { exact: true }).fill('14:30');
  await button(page, 'Enregistrer').tap();

  // Groups are numbered in order: late (09:00 has passed), then coming up.
  await expect(page.getByText(/01\s+En retard/)).toBeVisible();
  await expect(page.getByText(/02\s+À venir/)).toBeVisible();
  await expect(row(page, 'Boire de l’eau')).toContainText('tous les jours à 09:00');
  await expect(row(page, 'Psychiatre')).toContainText('Demain 14:30');

  // Tomorrow's appointment is announced on Today.
  await tab(page, "Aujourd'hui").tap();
  await expect(row(page, 'Psychiatre')).toContainText('Demain 14:30');
  await tab(page, 'Rappels').tap();

  await row(page, 'Boire de l’eau').getByRole('button', { name: 'Fait', exact: true }).tap();
  await expect(row(page, 'Boire de l’eau')).toContainText("Fait aujourd'hui");
  await expect(page.getByText(/01\s+Aujourd'hui/)).toBeVisible();

  await row(page, 'Psychiatre').getByRole('button', { name: 'Fait', exact: true }).tap();
  // A one-off appointment is switched off once done.
  await expect(page.getByText(/Désactivés/)).toBeVisible();

  await page.reload();
  await expect(row(page, 'Boire de l’eau')).toContainText("Fait aujourd'hui");
});
