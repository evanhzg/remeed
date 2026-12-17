import { button, expect, test } from './fixtures';

const links = { apple: 'link[rel="apple-touch-icon"]', manifest: 'link[rel="manifest"]' };

test('the app icon can be flat or in relief, from Réglages or from a link', async ({ page }) => {
  await page.goto('settings/look');
  await expect(page.locator(links.apple)).toHaveAttribute('href', '/remeed/apple-touch-icon.png');
  await button(page, 'À plat').tap();
  await expect(page.locator(links.apple)).toHaveAttribute('href', '/remeed/flat/apple-touch-icon.png');
  // Kept after a reload.
  await page.goto('stock');
  await expect(page.locator(links.manifest)).toHaveAttribute('href', '/remeed/manifest-flat.webmanifest');
  await page.goto('./?icone=relief');
  await expect(page.locator(links.apple)).toHaveAttribute('href', '/remeed/apple-touch-icon.png');
});
