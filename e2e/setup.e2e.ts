import type { Page } from '@playwright/test';
import { button, expect, tab, test } from './fixtures';

// The first-launch set-up is what these tests are about.
// Still pictures: CI draws the 3D scenes without a graphics card.
test.use({ skipSetup: false, contextOptions: { reducedMotion: 'reduce' } });

/** From the first screen to "what matters to you", without playing. */
async function skimTour(page: Page) {
  await button(page, "C’est parti").tap();
  for (let i = 0; i < 7; i++) await button(page, 'Suivant').tap();
  // Signed in (the tests' default): the account step only says so.
  await expect(page.getByTestId('tour-signed-in')).toBeVisible();
  await button(page, 'Suivant').tap();
}

test('first start: the loader gives way to the tour, and its buttons work', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#boot')).toBeVisible();
  // Drawing the first scene without a graphics card takes a while.
  await expect(page.getByText('Bienvenue dans remeed')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('stage')).toBeVisible();

  await button(page, "C’est parti").tap();
  // Who remeed is for: "Moi" unless said otherwise.
  await expect(button(page, 'Moi')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Suivant').tap();
  // What they live with decides what comes next: the glucose screen for diabetes.
  await expect(page.getByText('Avec quoi vivez-vous ?')).toBeVisible();
  await button(page, 'Diabète').tap();
  await expect(button(page, 'Diabète')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Suivant').tap();
  const glucose = page.getByTestId('tour-glucose');
  await expect(glucose).toHaveText('110');
  await expect(page.getByText('Dans la cible')).toBeVisible();
  for (let i = 0; i < 4; i++) await button(page, 'Plus haut').tap();
  await expect(glucose).toHaveText('190');
  await expect(page.getByText('Haut', { exact: true })).toBeVisible();

  await button(page, 'Suivant').tap();
  await expect(page.getByTestId('tour-left')).toHaveText('8 comprimés restants');
  for (let i = 0; i < 6; i++) await button(page, "J’ai pris ma dose").tap();
  await expect(page.getByTestId('tour-left')).toHaveText('Plus que 2 : ajouté à la liste Pharmacie');

  await button(page, 'Suivant').tap();
  await button(page, 'Faire sonner').tap();
  await button(page, 'Suivant').tap();
  await button(page, 'Ajouter un proche').tap();
  await expect(page.getByTestId('tour-people')).toHaveText('2 personnes, chacune sa couleur');
  await button(page, 'Retour').tap();
  await expect(page.getByText('Un rappel au bon moment')).toBeVisible();
  await button(page, 'Suivant').tap();
  await button(page, 'Suivant').tap();
  // Like the phone unless another one is picked; the choice shows at once and stays after "Passer".
  await expect(page.getByText('Clair ou sombre ?')).toBeVisible();
  await expect(button(page, 'Auto')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Sombre').tap();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Skipping lands in the app, with nothing of the demo saved, and the tour stays away.
  await button(page, 'Passer').tap();
  for (const name of ["Aujourd’hui", 'Stock', 'Plan', 'Suivi']) await expect(tab(page, name)).toBeVisible();
  await expect(page.getByTestId('care-ask')).toBeVisible();
  await expect(page.getByText('Saisir une première mesure')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(tab(page, 'Stock')).toBeVisible();
  await expect(page.getByText('Bienvenue dans remeed')).toHaveCount(0);
});

test('first launch: the set-up chooses the bar, and Réglages changes it later', async ({ page }) => {
  await page.goto('./');
  await skimTour(page);
  await expect(page.getByRole('heading', { name: "Qu’est-ce qui compte le plus pour vous ?" })).toBeVisible();
  // No bar behind the set-up.
  await expect(tab(page, 'Stock')).toHaveCount(0);

  await button(page, 'Objectifs').tap();
  await button(page, 'Courses').tap();
  await button(page, 'Suivant').tap();

  // Step 2 starts from what the priorities suggest: Aujourd'hui, Objectifs, Courses, Stock.
  await expect(page.getByRole('heading', { name: 'Votre barre de navigation' })).toBeVisible();
  await expect(page.getByTestId('nav-slot')).toHaveCount(4);
  await button(page, 'Suivant').tap();
  await expect(page.getByRole('heading', { name: "C’est prêt" })).toBeVisible();
  await button(page, 'Commencer').tap();

  await expect(tab(page, "Aujourd’hui")).toBeVisible();
  await expect(tab(page, 'Objectifs')).toBeVisible();
  await expect(tab(page, 'Courses')).toBeVisible();
  await expect(tab(page, 'Stock')).toBeVisible();
  await expect(tab(page, 'Plan')).toHaveCount(0);

  await tab(page, 'Objectifs').tap();
  await expect(page).toHaveURL(/\/objectives$/);
  await expect(tab(page, 'Objectifs')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Aucun objectif.')).toBeVisible();
  await tab(page, 'Courses').tap();
  await expect(page).toHaveURL(/\/groceries$/);

  // It does not come back after a reload.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Courses' })).toBeVisible();
  await expect(tab(page, 'Objectifs')).toBeVisible();

  // Réglages: the sections left off stay reachable, and the bar can change.
  await page.goto('settings/nav');
  const card = page.getByTestId('nav-settings');
  await expect(card.getByRole('button', { name: 'Ouvrir Plan' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Ouvrir Suivi' })).toBeVisible();
  await card.getByTestId('nav-slot').nth(1).getByRole('button', { name: 'Plan', exact: true }).tap();
  await expect(tab(page, 'Plan')).toBeVisible();
  await expect(tab(page, 'Objectifs')).toHaveCount(0);
  await card.getByRole('button', { name: 'Ouvrir Objectifs' }).tap();
  await expect(page).toHaveURL(/\/objectives$/);
});

test('someone who already uses the app keeps their bar through the set-up', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('remeed-v1')) {
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [{ id: 'a', name: 'Stylos', icon: 'cube', unit: 'u', qty: 3, minQty: 1, leadDays: 7, createdAt: 1, type: 'other' }], moves: [] }, version: 2 }));
    }
  });
  await page.goto('./');
  await skimTour(page);
  await expect(page.getByText('Vos choix actuels sont conservés. Changez ce que vous voulez.')).toBeVisible();
  await button(page, 'Garder tel quel').tap();
  await button(page, 'Suivant').tap();
  await button(page, 'Commencer').tap();
  for (const name of ["Aujourd’hui", 'Stock', 'Plan', 'Suivi']) await expect(tab(page, name)).toBeVisible();
});

test('signed in for the first time after a tour without an account: only the end of the tour, then the bar is kept with the account', async ({ page }) => {
  await page.goto('welcome?part=end');
  await expect(page.getByRole('heading', { name: "Qu’est-ce qui compte le plus pour vous ?" })).toBeVisible();
  await button(page, 'Suivant').tap();
  await expect(page.getByRole('heading', { name: 'Votre barre de navigation' })).toBeVisible();
  await button(page, 'Suivant').tap();
  await expect(page.getByRole('heading', { name: "C’est prêt" })).toBeVisible();
  await button(page, 'Commencer').tap();
  await expect(page).toHaveURL(/\/$/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-nav-prefs') ?? '{}').state);
  expect(saved.setupDone).toBe(true);
});
