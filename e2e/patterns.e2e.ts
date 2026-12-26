import { button, expect, test } from './fixtures';

test('links in the data: described with how sure and on how many days, or what is still missing', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    const tracks = Array.from({ length: 20 }, (_, i) => {
      const short = i % 2 === 0;
      const at = new Date(Date.now() - (i + 1) * 86_400_000);
      at.setHours(9, 0, 0, 0);
      return { id: `k${i}`, kind: 'check', at: at.toISOString(), values: { sleep: short ? 5 : 8, energy: short ? 3 + (i % 3) : 7 + (i % 3), headache: 0 } };
    });
    localStorage.setItem('remeed-care', JSON.stringify({ state: { care: { conditions: ['sleep'], measures: ['sleep', 'energy', 'headache'], custom: [] }, tracks }, version: 0 }));
  });
  await page.goto('follow?view=tools');
  await button(page, 'Liens dans vos données').tap();
  await expect(page).toHaveURL(/\/patterns$/);
  const card = page.getByTestId('pattern').filter({ hasText: 'Sommeil et énergie' });
  await expect(card).toContainText('Lien net');
  await expect(card).toContainText('20 jours avec les deux');
  await expect(card).toContainText('Après une nuit de moins de 6,5 h (10 jours) : énergie 3,9/10.');
  await expect(card).toContainText('Après les autres nuits (10 jours) : énergie 8/10.');
  // No headache at all: the same on both sides.
  await expect(page.getByTestId('pattern').filter({ hasText: 'Sommeil et maux de tête' })).toContainText('Pas de lien visible');
  await expect(page.getByText("ce n’est ni une cause ni un conseil", { exact: false })).toBeVisible();
});

test('before enough days, it says what is needed', async ({ page }) => {
  await page.goto('patterns');
  await expect(page.getByText('Pas encore assez de jours')).toBeVisible();
  await expect(page.getByText('14 jours ou plus', { exact: false })).toBeVisible();
});
