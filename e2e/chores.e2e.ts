import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

// Chores and routines (R073): who does it, a list that starts over each week, and turns.
const tick = (page: Page, name: string | RegExp) => page.getByRole('checkbox', { name, exact: typeof name === 'string' });
const row = (page: Page, text: string) => page.getByTestId('list-entry').filter({ hasText: text });

async function give(page: Page, task: string, name: string) {
  await button(page, new RegExp(`^Modifier ${task}`)).tap();
  const sheet = page.getByTestId('entry-sheet');
  await expect(sheet.getByTestId('who-does')).toContainText('Qui s’en charge\u00a0?');
  await sheet.getByRole('button', { name: 'Quelqu’un d’autre…' }).tap();
  await field(page, 'Prénom').fill(name);
  await button(page, 'Enregistrer').tap();
  await expect(sheet).toHaveCount(0);
}

test('chores: who does it, a list that starts over each Monday, and turns that move on (V9–V12)', async ({ page }) => {
  // Wednesday 6 January 2027, 10:00 in Paris.
  await page.clock.install({ time: new Date('2027-01-06T09:00:00Z') });
  await page.goto('plan?tab=lists');
  await button(page, 'Nouvelle liste').tap();
  await page.getByRole('button', { name: 'À faire', exact: true }).tap();
  await field(page, 'Nom de la liste').fill('Maison');
  await button(page, 'Créer').tap();
  for (const task of ['Salle de bain', 'Vaisselle']) {
    await field(page, 'Ajouter une tâche').fill(task);
    await field(page, 'Ajouter une tâche').press('Enter');
  }

  // V9: the row says who, and a screen reader hears it with the task.
  await give(page, 'Salle de bain', 'Zoé');
  await give(page, 'Vaisselle', 'Manon');
  await expect(row(page, 'Salle de bain').getByTestId('does-it')).toHaveText('Zoé s’en charge');
  await expect(tick(page, 'Salle de bain, Zoé s’en charge')).toBeVisible();
  // Typed once, the name is offered again.
  await button(page, /^Modifier Vaisselle/).tap();
  await expect(page.getByTestId('who-does').getByRole('button', { name: 'Zoé' })).toBeVisible();
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('entry-sheet')).toHaveCount(0, { timeout: 500 });
  }).toPass();

  // Every week on Monday, with turns.
  await button(page, 'Options de Maison').tap();
  const options = page.getByTestId('repeat-options');
  await options.getByRole('button', { name: 'Chaque semaine' }).tap();
  await expect(options.getByRole('button', { name: 'Lundi' })).toHaveAttribute('aria-pressed', 'true');
  await expect(options).toContainText('Ce qui est fait revient à faire chaque lundi à minuit.');
  await options.getByRole('button', { name: 'Chacun son tour' }).tap();
  await expect(page.getByTestId('turns')).toContainText('1. Zoé');
  await expect(page.getByTestId('turns')).toContainText('2. Manon');
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('repeat-options')).toHaveCount(0, { timeout: 500 });
  }).toPass();

  // Given a chore after the turns were set, Lucas is offered to join them, not numbered.
  // Just after a sheet closed, the first Enter can be lost: typed again until the row is there.
  await expect(async () => {
    if ((await row(page, 'Poubelles').count()) === 0) {
      await field(page, 'Ajouter une tâche').fill('Poubelles');
      await field(page, 'Ajouter une tâche').press('Enter');
    }
    await expect(row(page, 'Poubelles')).toHaveCount(1, { timeout: 1000 });
  }).toPass();
  await give(page, 'Poubelles', 'Lucas');
  // "Someone else…" opened with nothing typed: leaving asks nothing.
  await button(page, /^Modifier Poubelles/).tap();
  await page.getByTestId('who-does').getByRole('button', { name: 'Quelqu’un d’autre…' }).tap();
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('entry-sheet')).toHaveCount(0, { timeout: 500 });
  }).toPass();
  await button(page, 'Options de Maison').tap();
  await expect(page.getByTestId('turns')).not.toContainText('3. Lucas');
  await expect(page.getByRole('button', { name: 'Ajouter Lucas au tour de rôle' })).toBeVisible();
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('repeat-options')).toHaveCount(0, { timeout: 500 });
  }).toPass();

  // V10/V11: ticked this week, it stays done until Monday 00:00.
  await tick(page, 'Salle de bain, Zoé s’en charge').tap();
  await expect(tick(page, 'Salle de bain')).toBeChecked();
  await page.clock.setSystemTime(new Date('2027-01-10T22:59:00Z')); // Sunday 23:59
  await page.reload();
  await expect(tick(page, 'Salle de bain')).toBeChecked();
  await page.clock.setSystemTime(new Date('2027-01-10T23:00:30Z')); // Monday 00:00
  await page.reload();
  // V12: back to do, and each chore moved on to the next person.
  await expect(tick(page, 'Salle de bain, Manon s’en charge')).not.toBeChecked();
  await expect(row(page, 'Vaisselle').getByTestId('does-it')).toHaveText('Zoé s’en charge');
});

test('a list that never starts over keeps what was ticked', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-06T09:00:00Z') });
  await page.goto('plan?tab=lists');
  await button(page, 'Nouvelle liste').tap();
  await page.getByRole('button', { name: 'À faire', exact: true }).tap();
  await field(page, 'Nom de la liste').fill('Papiers');
  await button(page, 'Créer').tap();
  await field(page, 'Ajouter une tâche').fill('Impôts');
  await field(page, 'Ajouter une tâche').press('Enter');
  await tick(page, 'Impôts').tap();
  await page.clock.setSystemTime(new Date('2027-01-20T09:00:00Z'));
  await page.reload();
  await expect(tick(page, /^Impôts/)).toBeChecked();
});
