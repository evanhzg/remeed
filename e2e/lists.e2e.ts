import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

const entries = (page: Page) => page.getByTestId('list-entry');
const entry = (page: Page, name: string) => entries(page).filter({ hasText: name });
const tick = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });

async function type(page: Page, text: string) {
  await field(page, 'Ajouter un article').fill(text);
  await field(page, 'Ajouter un article').press('Enter');
}

test('create a list, add parsed entries, tick, clear, and keep them after a reload', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Listes').tap();
  await expect(page.getByTestId('list-card')).toContainText('Courses');

  await button(page, 'Nouvelle liste').tap();
  await field(page, 'Nom de la liste').fill('Marché');
  await button(page, 'Créer').tap();
  await expect(page.getByRole('heading', { name: 'Marché' })).toBeVisible();
  // Back returns to the Listes side of Plan.
  await button(page, 'Retour').tap();
  await page.getByRole('link', { name: /Marché/ }).tap();

  await type(page, '2 lait');
  await expect(field(page, 'Ajouter un article')).toBeFocused();
  await expect(field(page, 'Ajouter un article')).toHaveValue('');
  // Keeps typing without touching the field again.
  await page.keyboard.type('500 g farine');
  await page.keyboard.press('Enter');
  await type(page, 'pommes x3');
  await expect(entry(page, 'lait')).toContainText('× 2');
  await expect(entry(page, 'farine')).toContainText('500 g');
  await expect(entry(page, 'pommes')).toContainText('× 3');
  await expect(entries(page)).toContainText(['pommes', 'lait', 'farine']); // by aisle

  await tick(page, 'lait').tap();
  await expect(tick(page, 'lait')).toBeChecked();
  await expect(entries(page).last()).toContainText('lait');
  await button(page, 'Vider les cochés').tap();
  await expect(entry(page, 'lait')).toHaveCount(0);
  // What was cleared is suggested again.
  await button(page, 'lait').tap();
  await expect(entry(page, 'lait')).toHaveCount(1);

  await button(page, 'Options de farine').tap();
  await field(page, 'Article').fill('farine T65');
  await button(page, 'Enregistrer').tap();
  await expect(entry(page, 'farine T65')).toBeVisible();

  await page.reload();
  await expect(entries(page)).toHaveCount(3);

  await page.goto('plan?tab=lists');
  const card = page.getByTestId('list-card').filter({ hasText: 'Marché' });
  await expect(card).toContainText('3 restants');
  await card.getByRole('button', { name: 'Options de Marché' }).tap();
  await field(page, 'Nom de la liste').fill('Dimanche');
  await button(page, 'Renommer').tap();
  const renamed = page.getByTestId('list-card').filter({ hasText: 'Dimanche' });
  await renamed.getByRole('button', { name: 'Options de Dimanche' }).tap();
  await button(page, 'Supprimer la liste').tap();
  await button(page, 'Toucher encore pour supprimer').tap();
  await expect(page.getByTestId('list-card')).toHaveCount(1);
});

test('quick add opens the groceries list ready to type', async ({ page }) => {
  await page.goto('lists?add=1');
  await expect(page.getByRole('heading', { name: 'Courses' })).toBeVisible();
  await expect(field(page, 'Ajouter un article')).toBeFocused();
});

test('a low stock item goes to the groceries, then back into the stock', async ({ page }) => {
  await page.goto('add');
  await page.getByRole('button', { name: /Autre Tout le reste/ }).tap();
  await field(page, 'Nom').fill('Lingettes');
  await field(page, /^Quantité/).fill('1');
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Retour')).toBeVisible();

  await page.goto('stock');
  const card = page.getByTestId('item-card').filter({ hasText: 'Lingettes' });
  await card.getByRole('button', { name: 'Ajouter aux courses' }).tap();
  // Once on the list, the same button leads there instead of adding twice.
  await card.getByRole('button', { name: 'Sur la liste' }).tap();

  await expect(entries(page)).toHaveCount(1);
  await expect(entry(page, 'Lingettes')).toContainText('En stock : 1');
  await tick(page, 'Lingettes').tap();
  await button(page, 'Un de plus').tap();
  await button(page, '+2 en stock').tap();
  await expect(entry(page, 'Lingettes')).toContainText('En stock : 3');
  await expect(entry(page, 'Lingettes')).toContainText('Ajouté au stock');
});

test('something already at home moves below what is to buy, and stays there', async ({ page }) => {
  await page.goto('lists?add=1');
  await expect(page.getByText('Les articles déjà achetés apparaîtront ici.')).toBeVisible();
  await type(page, 'savon');
  await type(page, 'lait');
  await expect(page.getByText('Les articles déjà achetés apparaîtront ici.')).toBeVisible();

  // From the details.
  await button(page, 'Options de lait').tap();
  await button(page, 'À la maison').tap();
  await expect(tick(page, 'lait, à la maison')).toBeVisible();
  await expect(entries(page)).toContainText(['savon', 'lait']);
  await button(page, 'Options de lait').tap();

  // With a long press on the row.
  await tick(page, 'savon').click({ delay: 800 });
  await expect(tick(page, 'savon, à la maison')).not.toBeChecked();

  await page.reload();
  await expect(tick(page, 'lait, à la maison')).toBeVisible();
  await tick(page, 'lait, à la maison').tap();
  await expect(tick(page, 'lait')).toBeChecked();
  await expect(entries(page).last()).toContainText('lait');
});
