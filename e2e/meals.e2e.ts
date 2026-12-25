import { button, expect, field, test } from './fixtures';

test('a saved food and a meal prefill the carbs in Saisie', async ({ page }) => {
  await page.goto('meals');
  await button(page, 'Nouvel aliment').tap();
  await field(page, 'Nom').fill('Pain');
  await field(page, 'Glucides par portion (g)').fill('15');
  await button(page, 'Enregistrer').tap();

  await button(page, 'Composer un repas').tap();
  await field(page, 'Nom').fill('Petit déjeuner');
  await button(page, /une demi-portion de plus/).tap(); // half a portion per step
  await button(page, /une demi-portion de plus/).tap();
  await button(page, /une demi-portion de plus/).tap();
  await expect(page.getByText('Total : 22,5 g de glucides')).toBeVisible();
  await button(page, 'Enregistrer').tap();

  await page.goto('log');
  await button(page, 'Pain · 15 g').tap();
  await expect(field(page, 'Glucides (g)')).toHaveValue('15');
  await button(page, 'Petit déjeuner · 22,5 g').tap();
  await expect(field(page, 'Glucides (g)')).toHaveValue('37,5');
  await button(page, 'Enregistrer').tap();

  await page.goto('follow?view=journal');
  await expect(page.getByRole('button', { name: /37,5 g$/ })).toBeVisible();
});
