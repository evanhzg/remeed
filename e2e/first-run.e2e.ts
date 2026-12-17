import { button, expect, tab, test } from './fixtures';

test('empty screens render on a first visit', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('Saisir une première mesure')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tout va bien.' })).toBeVisible();
  await expect(button(page, 'Ajouter un premier article')).toBeVisible();

  await tab(page, 'Stock').tap();
  await expect(page.getByRole('heading', { name: 'Stock' })).toBeVisible();
  await expect(page.getByText('Aucun article.')).toBeVisible();

  await tab(page, 'Plan').tap();
  await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
  await expect(page.getByText('Suggestions')).toBeVisible();

  await tab(page, 'Suivi').tap();
  await expect(page.getByRole('heading', { name: 'Suivi' })).toBeVisible();
  await expect(page.getByText('Saisir une première mesure')).toBeVisible();
});

test('a deep link loads the app directly', async ({ page }) => {
  await page.goto('stock');
  await expect(page.getByRole('heading', { name: 'Stock' })).toBeVisible();
});

test('an empty screen shows its 3D object where there is a graphics chip, its icon elsewhere', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // What the browser says it draws with differs per engine: say it here.
  const drawWith = (chip: string) =>
    page.addInitScript((chip) => {
      const real = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (this: WebGL2RenderingContext, name: number) {
        return name === 0x9246 ? chip : real.call(this, name);
      };
    }, chip);
  await drawWith('SwiftShader');
  await page.goto('stock');
  await expect(page.getByText('Aucun article.')).toBeVisible();
  await expect(page.getByTestId('stage')).toHaveCount(0);
  await drawWith('A chip');
  await page.reload();
  await expect(page.getByTestId('stage')).toBeVisible({ timeout: 15_000 });
});
