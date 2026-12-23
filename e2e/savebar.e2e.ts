import { button, expect, field, test } from './fixtures';

const save = (page: Parameters<typeof button>[0]) => button(page, 'Enregistrer');

async function newItem(page: Parameters<typeof button>[0]) {
  await page.goto('add');
  await button(page, /Capteur CGM/).tap();
  await button(page, 'Dexcom G7').tap();
  await field(page, 'Quantité').fill('3');
  await save(page).tap();
  await expect(button(page, 'Retour')).toBeVisible();
}

test('a new item can be saved once it is valid; an edit saves only after a change', async ({ page }) => {
  await page.goto('add');
  // Nothing chosen yet: Save is there, greyed.
  await expect(save(page)).toBeDisabled();
  await button(page, /Capteur CGM/).tap();
  await expect(save(page)).toBeDisabled(); // a name is required
  await button(page, 'Dexcom G7').tap();
  await expect(save(page)).toBeEnabled();
});

test('the item screen: Save greyed until something changes, then back to grey after saving', async ({ page }) => {
  await newItem(page);
  await button(page, 'Détails').tap();
  await expect(save(page)).toBeVisible();
  await expect(save(page)).toBeDisabled();

  await field(page, 'Alerte sous').fill('5');
  await expect(save(page)).toBeEnabled();
  // Putting the value back greys it again: it is compared with what was saved.
  await field(page, 'Alerte sous').fill('1');
  await expect(save(page)).toBeDisabled();

  await field(page, 'Alerte sous').fill('4');
  await save(page).tap();
  await expect(save(page)).toBeDisabled();
  await expect(field(page, 'Alerte sous')).toHaveValue('4');
});

test('the Save bar stays on screen at 390 px and clear of the tab bar', async ({ page }) => {
  await newItem(page);
  await button(page, 'Détails').tap();
  const bar = await page.getByTestId('save-footer').boundingBox();
  const tabs = await page.getByRole('tablist').last().boundingBox();
  expect(bar).not.toBeNull();
  expect(bar!.y + bar!.height).toBeLessThanOrEqual(tabs!.y + 1);
  await expect(save(page)).toBeInViewport();
});

test('leaving with changes asks first, once; a clean form just closes', async ({ page }) => {
  await newItem(page);
  // Clean: back leaves at once.
  await page.goto('stock');
  await page.getByTestId('item-card').first().tap();
  await button(page, 'Retour').tap();
  await expect(page).toHaveURL(/stock/);

  await page.getByTestId('item-card').first().tap();
  await button(page, 'Détails').tap();
  await field(page, 'Alerte sous').fill('9');
  await button(page, 'Retour').tap();
  await expect(page.getByTestId('discard-dialog')).toBeVisible();
  await expect(page.getByText('Abandonner les modifications ?')).toBeVisible();

  // Continuer keeps the form as it is.
  await button(page, 'Continuer').tap();
  await expect(page.getByTestId('discard-dialog')).toBeHidden();
  await expect(field(page, 'Alerte sous')).toHaveValue('9');

  await button(page, 'Retour').tap();
  await button(page, 'Abandonner').tap();
  await expect(page).toHaveURL(/stock/);
  await page.getByTestId('item-card').first().tap();
  await button(page, 'Détails').tap();
  await expect(field(page, 'Alerte sous')).toHaveValue('1');
});

test('an appointment keeps Save greyed until it has a title', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Ajouter un rendez-vous').last().tap();
  await expect(save(page)).toBeDisabled();
  await button(page, 'Psychiatre').tap();
  await expect(save(page)).toBeEnabled();
});

test('a list entry editor opens with Save greyed', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Listes').tap();
  await button(page, 'Nouvelle liste').tap();
  await field(page, 'Nom de la liste').fill('Marché');
  await button(page, 'Créer').tap();
  await field(page, 'Ajouter un article').fill('lait');
  await field(page, 'Ajouter un article').press('Enter');
  await button(page, /^Modifier Lait/).tap();
  await expect(save(page)).toBeDisabled();
  await field(page, 'Article').fill('lait demi-écrémé');
  await expect(save(page)).toBeEnabled();
});

test('editing a step, a goal or a list entry: Save is in view without scrolling', async ({ page }) => {
  // A short screen, where the forms are longer than the sheet.
  await page.setViewportSize({ width: 375, height: 560 });
  await page.goto('plan?tab=goals');
  await button(page, 'Nouvel objectif').tap();
  await field(page, 'Titre').fill('Courir');
  await button(page, 'Créer').tap();
  await field(page, 'Étapes, une par ligne').fill('Sortie longue');
  await button(page, 'Ajouter (1)').tap();
  await button(page, 'Détails de Sortie longue').tap();
  await expect(save(page)).toBeInViewport({ ratio: 1 });
  await page.getByTestId('step-sheet').getByRole('button', { name: 'Fermer' }).tap();
  await button(page, 'Options de Courir').tap();
  await expect(save(page)).toBeInViewport({ ratio: 1 });

  await page.goto('plan?tab=lists');
  await button(page, 'Nouvelle liste').tap();
  await field(page, 'Nom de la liste').fill('Marché');
  await button(page, 'Créer').tap();
  await field(page, 'Ajouter un article').fill('lait');
  await field(page, 'Ajouter un article').press('Enter');
  await button(page, /^Modifier Lait/).tap();
  await expect(save(page)).toBeInViewport({ ratio: 1 });
});
