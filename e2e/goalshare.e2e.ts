import { button, expect, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-goals')) return;
    localStorage.setItem('remeed-goals', JSON.stringify({
      state: { goals: [{ id: 'g1', title: 'Courir un 10 km', accent: 'sage', createdAt: 1, updatedAt: 1 }], steps: [] },
      version: 1,
    }));
  });
});

// Signed out (the tests cannot reach Supabase): the sheet explains it and points to Réglages.
test('the Partager button opens the share sheet', async ({ page }) => {
  await page.goto('goals/g1');
  await button(page, 'Partager').tap();
  const sheet = page.getByTestId('share-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Partager « Courir un 10 km »' })).toBeVisible();
  await expect(sheet).toContainText('Connectez-vous (Réglages) pour partager un objectif.');
  await sheet.getByRole('button', { name: 'Fermer' }).tap();
  await expect(sheet).toHaveCount(0);
});
