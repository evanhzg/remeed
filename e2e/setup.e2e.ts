import { button, expect, tab, test } from './fixtures';

// The first-launch set-up is what these tests are about.
test.use({ skipSetup: false });

test('first launch: the set-up chooses the bar, and Réglages changes it later', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: "Qu'est-ce qui compte le plus pour vous ?" })).toBeVisible();
  // No bar behind the set-up.
  await expect(tab(page, 'Stock')).toHaveCount(0);

  await button(page, 'Objectifs').tap();
  await button(page, 'Courses').tap();
  await button(page, 'Suivant').tap();

  // Step 2 starts from what the priorities suggest: Aujourd'hui, Objectifs, Courses, Stock.
  await expect(page.getByRole('heading', { name: 'Votre barre de navigation' })).toBeVisible();
  await expect(page.getByTestId('nav-slot')).toHaveCount(4);
  await button(page, 'Suivant').tap();
  await expect(page.getByRole('heading', { name: "C'est prêt" })).toBeVisible();
  await button(page, 'Commencer').tap();

  await expect(tab(page, "Aujourd'hui")).toBeVisible();
  await expect(tab(page, 'Objectifs')).toBeVisible();
  await expect(tab(page, 'Courses')).toBeVisible();
  await expect(tab(page, 'Stock')).toBeVisible();
  await expect(tab(page, 'Plan')).toHaveCount(0);

  await tab(page, 'Objectifs').tap();
  await expect(page).toHaveURL(/\/remeed\/objectives$/);
  await expect(tab(page, 'Objectifs')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Aucun objectif.')).toBeVisible();
  await tab(page, 'Courses').tap();
  await expect(page).toHaveURL(/\/remeed\/groceries$/);

  // It does not come back after a reload.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Courses' })).toBeVisible();
  await expect(tab(page, 'Objectifs')).toBeVisible();

  // Réglages: the sections left off stay reachable, and the bar can change.
  await page.goto('settings');
  const card = page.getByTestId('nav-settings');
  await expect(card.getByRole('button', { name: 'Ouvrir Plan' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Ouvrir Suivi' })).toBeVisible();
  await card.getByTestId('nav-slot').nth(1).getByRole('button', { name: 'Plan', exact: true }).tap();
  await expect(tab(page, 'Plan')).toBeVisible();
  await expect(tab(page, 'Objectifs')).toHaveCount(0);
  await card.getByRole('button', { name: 'Ouvrir Objectifs' }).tap();
  await expect(page).toHaveURL(/\/remeed\/objectives$/);
});

test('someone who already uses the app keeps their bar through the set-up', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('remeed-v1')) {
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [{ id: 'a', name: 'Stylos', icon: 'cube', unit: 'u', qty: 3, minQty: 1, leadDays: 7, createdAt: 1, type: 'other' }], moves: [] }, version: 2 }));
    }
  });
  await page.goto('./');
  await expect(page.getByText('Vos choix actuels sont conservés. Changez ce que vous voulez.')).toBeVisible();
  await button(page, 'Garder tel quel').tap();
  await button(page, 'Suivant').tap();
  await button(page, 'Commencer').tap();
  for (const name of ["Aujourd'hui", 'Stock', 'Plan', 'Suivi']) await expect(tab(page, name)).toBeVisible();
});
