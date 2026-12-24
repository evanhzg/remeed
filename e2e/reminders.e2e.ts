import type { Page } from '@playwright/test';
import { button, expect, field, tab, test } from './fixtures';

test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-12T09:00:00Z') })); // 10:00 in Paris

const row = (page: Page, name: string) => page.getByTestId('reminder-row').filter({ hasText: name });

test('a daily reminder and a timed appointment are grouped and can be done', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Ajouter un rappel').tap();
  await field(page, 'Titre').fill('Boire de l’eau');
  await button(page, 'Répéter').tap();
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
  await expect(row(page, 'Boire de l’eau')).toContainText('09:00');
  await expect(row(page, 'Psychiatre')).toContainText('Demain 14:30');

  // Tomorrow's appointment is announced on Today.
  await tab(page, "Aujourd'hui").tap();
  await expect(row(page, 'Psychiatre')).toContainText('Demain 14:30');
  await tab(page, 'Plan').tap();

  await row(page, 'Boire de l’eau').getByRole('button', { name: 'Fait', exact: true }).tap();
  await expect(page.getByTestId('done-today')).toContainText("Fait aujourd'hui · 1");
  await expect(page.getByTestId('done-today')).toContainText('Boire de l’eau');
  await expect(row(page, 'Boire de l’eau')).toHaveCount(0);

  await row(page, 'Psychiatre').getByRole('button', { name: 'Fait', exact: true }).tap();
  // A one-off appointment is switched off once done, and filed with what is done.
  await expect(page.getByText(/\d+\s+Faits/)).toBeVisible();

  await page.reload();
  await expect(page.getByTestId('done-today')).toContainText('Boire de l’eau');
});

const daily = async (page: Page, title: string, time: string, insist: boolean) => {
  await page.goto('reminder');
  await field(page, 'Titre').fill(title);
  await button(page, 'Répéter').tap();
  await expect(page.getByTestId('insist')).toHaveCount(0); // needs a time
  await field(page, 'Heure').fill(time);
  if (insist) await button(page, "Me relancer tant que ce n'est pas fait").tap();
  await button(page, 'Enregistrer').tap();
};

test('a reminder that rings can be put off, skipped, or done', async ({ page }) => {
  await daily(page, 'Comprimé', '09:30', true);
  // What a notification opens.
  await page.goto('.');
  const id = await page.evaluate(() => (JSON.parse(localStorage.getItem('remeed-reminders')!) as { state: { reminders: { id: string; insist?: boolean }[] } }).state.reminders.find((r) => r.insist)!.id);
  await page.goto(`?due=${id}&day=2027-01-12`);
  await expect(page).toHaveURL(/\/due\?id=/);
  await expect(page.getByTestId('due')).toContainText('Prévu à 09:30');

  await button(page, '30 min').tap();
  await expect(page.getByText('Sonne de nouveau à 10:30').first()).toBeVisible();
  await expect(row(page, 'Comprimé')).toContainText('Rappel 10:30');

  await row(page, 'Comprimé').getByRole('button', { name: 'Plus tard' }).tap();
  await button(page, 'Pas cette fois').tap();
  await expect(row(page, 'Comprimé')).toHaveCount(0);
  await page.getByRole('button', { name: 'Annuler', exact: true }).tap();
  await expect(row(page, 'Comprimé')).toBeVisible();

  await row(page, 'Comprimé').getByRole('button', { name: 'Plus tard' }).tap();
  await page.getByTestId('due').getByRole('button', { name: 'Fait' }).tap();
  await expect(row(page, 'Comprimé')).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/); // going back, unfinished, would cancel the next address
  await page.goto(`due?id=${id}`);
  await expect(page.getByText('Déjà fait. Rien de plus à faire.')).toBeVisible();
  // Kept in the reminder.
  await page.goto(`reminder?id=${id}`);
  await expect(button(page, "Me relancer tant que ce n'est pas fait")).toHaveAttribute('aria-pressed', 'true');
});

test('quiet hours are kept', async ({ page }) => {
  await page.goto('settings/push');
  const card = page.getByTestId('quiet-hours');
  await expect(card.getByLabel('De', { exact: true })).toHaveCount(0);
  await card.getByRole('button', { name: 'Rester discret la nuit' }).tap();
  await card.getByLabel('De', { exact: true }).fill('23:00');
  await page.reload();
  await expect(card.getByLabel('De', { exact: true })).toHaveValue('23:00');
  await expect(card.getByLabel('À', { exact: true })).toHaveValue('07:30');
});

test('a reminder once, at a time typed as digits', async ({ page }) => {
  await page.goto('reminder');
  await field(page, 'Titre').fill('Appeler Marc');
  // Once is the default, on today.
  await expect(button(page, 'Une fois')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Jour', { exact: true })).toHaveValue('2027-01-12');
  await page.getByLabel('Jour', { exact: true }).fill('2027-01-13');
  const time = field(page, 'Heure');
  await expect(time).toHaveAttribute('inputmode', 'numeric');
  await time.pressSequentially('930');
  await expect(time).toHaveValue('09:30');
  await button(page, "Me relancer tant que ce n'est pas fait").tap();
  await button(page, 'Enregistrer').tap();

  await page.goto('plan');
  await expect(row(page, 'Appeler Marc')).toContainText('Demain 09:30');
  await expect(row(page, 'Appeler Marc')).not.toContainText('tous les jours');
  // The day after, it is late until marked done.
  await page.clock.runFor(2 * 86_400_000);
  await page.reload();
  await expect(page.getByText(/01\s+En retard/)).toBeVisible();
  await row(page, 'Appeler Marc').getByRole('button', { name: 'Fait' }).tap();
  await expect(page.getByText(/01\s+En retard/)).toHaveCount(0);
  await expect(page.getByText(/\d+\s+Passés/)).toBeVisible();
  await expect(page.getByText('Désactivés')).toHaveCount(0);
});
