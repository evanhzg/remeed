import { button, expect, tab, test } from './fixtures';

test.use({ guest: true });

test('without an account: Plan and Stock only, and the + is the way in', async ({ page }) => {
  await page.goto('./');
  // Today isn't for guests: Plan instead.
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
  const bar = page.getByRole('tablist');
  await expect(bar.getByRole('tab')).toHaveCount(2);
  await expect(tab(page, 'Stock')).toBeVisible();
  await expect(tab(page, "Aujourd'hui")).toHaveCount(0);
  await expect(tab(page, 'Suivi')).toHaveCount(0);
  await expect(button(page, 'Ajout rapide')).toHaveCount(0);
  await tab(page, 'Stock').tap();
  await expect(page.getByRole('heading', { name: 'Stock' })).toBeVisible();
  // A link to elsewhere lands on Plan.
  await page.goto('follow');
  await expect(page).toHaveURL(/\/plan$/);
  await page.goto('log');
  await expect(page).toHaveURL(/\/plan$/);
  await button(page, 'Connexion').tap();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(page.getByRole('textbox', { name: 'E-mail', exact: true })).toBeVisible();
});

test('without an account: remeed design leads to what meeds are, without a count', async ({ page }) => {
  await page.goto('settings');
  await expect(page.getByTestId('settings-design')).toBeVisible();
  await expect(page.getByTestId('settings-meeds')).toHaveCount(0);
  await page.goto('design');
  await page.getByTestId('meeds-link').tap();
  await expect(page).toHaveURL(/\/meeds$/);
  await expect(page.getByTestId('meeds-how')).toBeVisible();
});

test.describe('the welcome tour', () => {
  test.use({ skipSetup: false });
  test('asks to sign in, and without an account ends on Plan', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await expect(page).toHaveURL(/\/welcome$/);
    await button(page, "C'est parti").tap();
    for (let i = 0; i < 12; i++) {
      if (await page.getByRole('heading', { name: 'Votre compte' }).isVisible()) break;
      await button(page, 'Suivant').tap();
    }
    await expect(page.getByRole('heading', { name: 'Votre compte' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'E-mail', exact: true })).toBeVisible();
    await expect(button(page, 'Se connecter')).toBeVisible();
    await expect(button(page, 'Créer mon compte')).toBeVisible();
    await button(page, 'Continuer sans compte').tap();
    // No bar to choose without an account: straight to the end.
    await expect(page.getByRole('heading', { name: "Qu'est-ce qui compte le plus pour vous ?" })).toHaveCount(0);
    await button(page, 'Commencer').tap();
    await expect(page).toHaveURL(/\/plan$/);
  });
});
