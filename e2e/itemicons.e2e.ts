import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

// Drawn icons: given by a thing's name (tobacco too), or picked among many; a brand and a type.

const kept = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}').state, key);

async function pickIcon(page: Page, search: string, name: string) {
  await page.getByTestId('icon-field').last().tap();
  const picker = page.getByTestId('icon-picker');
  await expect(picker).toBeVisible();
  await picker.getByRole('searchbox', { name: 'Chercher une icône' }).fill(search);
  await picker.getByTestId(`icon-${name}`).tap();
  await expect(picker).toBeHidden();
}

test('a list entry: tobacco is drawn by itself, gets a brand and a type, and another icon', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Listes').tap();
  await page.getByRole('link', { name: /Courses/ }).tap();
  const add = field(page, 'Ajouter un article');
  for (const text of ['Tabac à rouler', 'Feuilles à rouler', 'Filtres', 'Briquet', 'Cigarettes']) {
    await add.fill(text);
    await add.press('Enter');
  }
  const rows = page.getByTestId('list-entry');
  await expect(rows).toHaveCount(5);
  // Each has its drawing, in gray.
  await expect(page.getByTestId('entry-icon').locator('svg')).toHaveCount(5);

  const row = rows.filter({ hasText: 'Tabac à rouler' });
  await row.getByRole('button').first().tap();
  const sheet = page.getByTestId('entry-sheet');
  await sheet.getByRole('textbox', { name: 'Marque', exact: true }).fill('Fleur du Pays');
  await sheet.getByRole('textbox', { name: 'Type', exact: true }).fill('paquet de 40 g');
  await expect(page.getByTestId('icon-field')).toContainText('Automatique');
  await pickIcon(page, 'feuille', 'leaf');
  await expect(page.getByTestId('icon-field')).toContainText('feuille');
  await sheet.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(row.getByTestId('entry-kind')).toHaveText('Fleur du Pays · paquet de 40 g');

  const st = await kept(page, 'remeed-lists');
  const saved = st.entries.find((e: { text: string }) => e.text === 'Tabac à rouler');
  expect(saved).toMatchObject({ brand: 'Fleur du Pays', variant: 'paquet de 40 g', icon: 'leaf' });
});

test('a stock item named for tobacco gets its drawing; its brand and type show on its card', async ({ page }) => {
  await page.goto('add');
  await page.getByRole('button', { name: /Autre/ }).first().tap();
  await field(page, 'Nom').fill('Tabac à rouler');
  await field(page, 'Marque').fill('Fleur du Pays');
  await field(page, 'Type').fill('paquet de 40 g');
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Retour')).toBeVisible();
  const st = await kept(page, 'remeed-v1');
  expect(st.items.at(-1)).toMatchObject({ name: 'Tabac à rouler', icon: 'paper-bag', brand: 'Fleur du Pays', variant: 'paquet de 40 g' });
  // Its own icon, picked on its screen.
  await button(page, 'Détails').tap();
  await pickIcon(page, 'cigarette', 'cigarette');
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await kept(page, 'remeed-v1')).items.at(-1).icon).toBe('cigarette');
});

test('a goal and a reminder get an icon of their own', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Objectifs').tap();
  await button(page, 'Nouvel objectif').tap();
  await field(page, 'Titre').fill('Arrêter de fumer');
  await button(page, 'Créer').tap();
  await expect(page.getByRole('heading', { name: 'Arrêter de fumer' })).toBeVisible();
  await page.getByRole('button', { name: /^Options/ }).first().tap();
  await expect(page.getByTestId('icon-field')).toContainText('Pastille');
  await pickIcon(page, 'arrêter', 'cigarette-off');
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await kept(page, 'remeed-goals')).goals[0].icon).toBe('cigarette-off');

  await page.goto('reminder');
  await page.getByRole('textbox').first().fill('Racheter des filtres');
  await pickIcon(page, 'filtres', 'cylinder');
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await kept(page, 'remeed-reminders')).reminders.find((r: { title: string }) => r.title === 'Racheter des filtres')?.icon).toBe('cylinder');
});
