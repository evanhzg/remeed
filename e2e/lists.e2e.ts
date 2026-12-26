import type { Page } from '@playwright/test';
import { button, expect, field, test, CONFIRM_MS } from './fixtures';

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
  await expect(entries(page)).toContainText(['Pommes', 'Lait', 'Farine']); // by aisle

  await tick(page, 'Lait').tap();
  await expect(tick(page, 'Lait')).toBeChecked();
  await expect(page.getByTestId('taken')).toContainText('Lait');
  await button(page, 'Vider les cochés').tap();
  await expect(entry(page, 'lait')).toHaveCount(0);
  // What was cleared is suggested again.
  await button(page, 'Lait').tap();
  await expect(entry(page, 'lait')).toHaveCount(1);

  // The left side of a row edits.
  await button(page, /^Modifier Farine/).tap();
  await field(page, 'Article').fill('farine T65');
  await button(page, 'Enregistrer').tap();
  await expect(entry(page, 'farine T65')).toBeVisible();

  await page.reload();
  await expect(entries(page)).toHaveCount(3);

  await page.goto('plan?tab=lists');
  const card = page.getByTestId('list-card').filter({ hasText: 'Marché' });
  await expect(card).toContainText('3 à prendre');
  await card.getByRole('link').tap();
  await button(page, 'Options de Marché').tap();
  await field(page, 'Nom de la liste').fill('Dimanche');
  await button(page, 'Renommer').tap();
  await expect(page.getByRole('heading', { name: 'Dimanche' }).first()).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, 'Options de Dimanche').tap();
  await button(page, 'Supprimer la liste').tap();
  await page.waitForTimeout(CONFIRM_MS);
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
  await card.getByRole('button', { name: 'Ajouter à Courses' }).tap();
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

test('right side takes, house marks at home, and a tap puts either back', async ({ page }) => {
  await page.goto('lists?add=1');
  const taken = page.getByTestId('taken');
  const toBuy = page.getByTestId('to-buy');
  await expect(taken).toHaveCount(0);
  await type(page, 'savon');
  await type(page, 'lait');

  await tick(page, 'Savon').tap();
  await expect(taken).toContainText('Savon');
  await button(page, 'À la maison : Lait').tap();
  await expect(tick(page, 'Lait, à la maison')).toBeVisible();
  await expect(toBuy.getByTestId('list-entry')).toHaveCount(0);
  await expect(toBuy).toContainText('Plus rien à prendre.');

  await page.reload();
  await tick(page, 'Lait, à la maison').tap();
  await tick(page, 'Savon').tap();
  await expect(toBuy.getByTestId('list-entry')).toHaveCount(2);
  await expect(taken.getByTestId('list-entry')).toHaveCount(0);
});

test('holding the right side notes what was taken instead, and editing can remove it', async ({ page }) => {
  await page.goto('lists?add=1');
  await type(page, '2 lait');

  await tick(page, 'Lait').click({ delay: 800 });
  const sheet = page.getByTestId('swap-sheet');
  await sheet.getByRole('button', { name: 'Autre marque' }).tap();
  await expect(field(page, 'Marque prise')).toHaveValue('Lait');
  await field(page, 'Marque prise').fill('Lactel');
  await sheet.getByRole('button', { name: 'Valider' }).tap();
  await expect(sheet).toHaveCount(0);

  await page.reload();
  const row = page.getByTestId('taken').getByTestId('list-entry');
  await expect(row.getByTestId('swap-brand')).toContainText('Lactel');
  await expect(row).toContainText('Autre marque');

  await button(page, 'Options de Lait').tap();
  await button(page, 'Retirer le remplacement').tap();
  await expect(row.getByTestId('swap-brand')).toHaveCount(0);
  await expect(tick(page, 'Lait')).toBeChecked();
});

test('common things suggested with their icon, then sorted by store and aisle', async ({ page }) => {
  await page.goto('plan?tab=lists');
  await page.getByRole('link', { name: /Courses/ }).tap();

  // Typing suggests common products; the typed quantity is kept.
  await field(page, 'Ajouter un article').fill('car');
  await button(page, 'Carottes').tap();
  await expect(entry(page, 'Carottes').getByTestId('entry-icon').locator('svg')).toBeVisible();
  await field(page, 'Ajouter un article').fill('2 lai');
  await button(page, 'Lait').tap();
  await expect(entry(page, 'Lait')).toContainText('× 2');
  await expect(entry(page, 'Lait').getByTestId('entry-icon').locator('svg')).toBeVisible();

  // Two stores, each with its aisles.
  await button(page, 'Options de Courses').tap();
  await button(page, 'Catégories').tap();
  const sheet = page.getByTestId('cats-sheet');
  await field(page, 'Nouvelle catégorie').fill('Lidl');
  await field(page, 'Nouvelle catégorie').press('Enter');
  await sheet.getByRole('button', { name: 'Ajouter Légumes' }).tap();
  await sheet.getByRole('button', { name: 'Ajouter Viande' }).tap();
  await expect(sheet.getByRole('button', { name: 'Retirer Viande' })).toBeVisible();
  await field(page, 'Nouvelle catégorie').fill('Carrefour');
  await field(page, 'Nouvelle catégorie').press('Enter');
  await sheet.getByRole('button', { name: 'Ajouter Jouets' }).tap();
  await expect(sheet.getByTestId('cat')).toHaveCount(2);
  await button(page, 'Fermer').last().tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // In a store, new things go to it, in the aisle that sells them.
  await button(page, 'Lidl').tap();
  await field(page, 'Ajouter un article').fill('steak haché');
  await field(page, 'Ajouter un article').press('Enter');
  const groups = page.getByTestId('cat-group');
  await expect(groups.first()).toContainText(/Viande.*Steak haché/);

  await button(page, 'Tout').tap();
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0)).toContainText('Lidl');
  await expect(groups.nth(1)).toContainText(/Sans catégorie.*Carottes/);

  // Moving one there picks its aisle.
  await button(page, /^Modifier Carottes/).tap();
  await page.getByTestId('entry-cat').getByRole('button', { name: 'Lidl' }).tap();
  await expect(page.getByTestId('entry-cat').getByRole('button', { name: 'Légumes' })).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Enregistrer').tap();
  await expect(groups.nth(0)).toContainText(/Lidl.*Légumes.*Carottes.*Viande.*Steak haché/);

  await page.reload();
  await expect(groups.nth(0)).toContainText(/Lidl.*Légumes.*Carottes/);
  await expect(button(page, 'Carrefour')).toBeVisible();
});

test('what is taken sits under what is left, folded once it is long', async ({ page }) => {
  await page.goto('lists?add=1');
  for (const text of ['savon', 'riz', 'sel', 'eau', 'lait']) await type(page, text);
  for (const name of ['Savon', 'Riz', 'Sel', 'Eau']) await tick(page, name).tap();
  const taken = page.getByTestId('taken');
  const below = async () => (await taken.boundingBox())!.y > (await page.getByTestId('to-buy').boundingBox())!.y;
  expect(await below()).toBe(true);
  // Ticking never folds it under the finger.
  await expect(taken.getByTestId('list-entry')).toHaveCount(4);

  await page.reload();
  await expect(taken.getByTestId('list-entry')).toHaveCount(0);
  await button(page, /^Pris · 4/i).tap();
  await expect(taken.getByTestId('list-entry')).toHaveCount(4);
  await expect(page.getByTestId('page-summary')).toContainText('1 à prendre sur 5');
  await button(page, 'Vider les cochés').tap();
  await expect(taken).toHaveCount(0);
});

test('a price is optional: typed with its €, totalled, edited and taken over', async ({ page }) => {
  await page.goto('lists?add=1');
  await type(page, 'savon');
  const summary = page.getByTestId('page-summary');
  await expect(summary).not.toContainText('€');

  await type(page, '2 lait 1,20 €');
  await expect(entry(page, 'Lait').getByTestId('entry-price')).toHaveText(/2,40\s€/);
  await expect(entry(page, 'Lait')).toContainText(/1,20\s€ l’unité/);
  await type(page, 'café 3€50');
  await expect(summary).toContainText('5,90 €');
  await expect(summary).toContainText('1 sans prix');

  await tick(page, 'Lait').tap();
  await expect(summary).toContainText('Dans le panier 2,40 € · reste 3,50 €');

  await button(page, /^Modifier Savon/).tap();
  await field(page, 'Prix (facultatif)').fill('2,10');
  await button(page, 'Enregistrer').tap();
  await expect(summary).toContainText('reste 5,60 €');
  await expect(summary).not.toContainText('sans prix');

  // The same thing again keeps its price.
  await type(page, 'café');
  // Already on the list: it is added to its row.
  await expect(entry(page, 'Café')).toContainText('× 2');
  await expect(entry(page, 'Café').getByTestId('entry-price')).toHaveText(/7,00\s€/);
  await page.reload();
  await expect(summary).toContainText('reste 9,10 €');
  await page.goto('plan?tab=lists');
  await expect(page.getByTestId('list-card')).toContainText('2 à prendre · 9,10 €');
});

test("last week's shop again: put all back in one tap, or pick the usual items from See all", async ({ page }) => {
  const ten = ['Pommes', 'Poires', 'Lait', 'Pain', 'Riz', 'Thé', 'Café', 'Sel', 'Sucre', 'Miel'];
  await page.goto('plan?tab=lists');
  await page.getByRole('link', { name: /Courses/ }).tap();
  await type(page, ten.join(', '));
  await expect(entries(page)).toHaveCount(10);
  await type(page, 'savon');
  await button(page, /^À la maison : Savon/).tap();
  for (const name of ten) await tick(page, name).tap();
  await expect(page.getByTestId('to-buy').getByTestId('list-entry')).toHaveCount(0);

  // One tap puts the ten back; at home stays at home; one undo ticks them again.
  await button(page, 'Options de Courses').tap();
  await button(page, 'Tout remettre à prendre').tap();
  await expect(page.getByTestId('to-buy').getByTestId('list-entry')).toHaveCount(10);
  await expect(tick(page, 'Savon, à la maison')).toBeChecked();
  await page.getByRole('button', { name: 'Annuler' }).tap();
  await expect(page.getByTestId('to-buy').getByTestId('list-entry')).toHaveCount(0);

  // Cleared, they come back from "See all", already ticked, in one tap with one undo.
  await button(page, 'Vider les cochés').tap();
  await expect(entries(page)).toHaveCount(1);
  await button(page, 'Tout voir (10), 10 articles habituels').tap();
  const sheet = page.getByTestId('usual-sheet');
  await expect(sheet.getByRole('checkbox')).toHaveCount(10);
  await expect(sheet.getByRole('checkbox', { name: 'Lait' })).toBeChecked();
  // Escape adds nothing (it counts once the sheet has slid in: tried until it does).
  await expect(async () => {
    await sheet.getByRole('checkbox', { name: 'Lait' }).press('Escape');
    await expect(sheet).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await expect(entries(page)).toHaveCount(1);
  await button(page, 'Tout voir (10), 10 articles habituels').tap();
  await sheet.getByRole('checkbox', { name: 'Miel' }).tap();
  await expect(sheet.getByRole('checkbox', { name: 'Miel' })).not.toBeChecked();
  await sheet.getByRole('button', { name: 'Ajouter 9' }).tap();
  await expect(page.getByTestId('to-buy').getByTestId('list-entry')).toHaveCount(9);
  await page.getByRole('button', { name: 'Annuler' }).tap();
  await expect(entries(page)).toHaveCount(1);
});

test('a task list marks all as to do', async ({ page }) => {
  await page.goto('plan?tab=lists');
  await button(page, 'Nouvelle liste').tap();
  await page.getByRole('button', { name: 'À faire', exact: true }).tap();
  await field(page, 'Nom de la liste').fill('Maison');
  await button(page, 'Créer').tap();
  await field(page, 'Ajouter une tâche').fill('Aspirateur');
  await field(page, 'Ajouter une tâche').press('Enter');
  await tick(page, 'Aspirateur').tap();
  await button(page, 'Options de Maison').tap();
  await button(page, 'Tout remettre à faire').tap();
  await expect(tick(page, 'Aspirateur')).not.toBeChecked();
});
