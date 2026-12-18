import { expect } from '@playwright/test';
import { test } from './fixtures';

// The installed iPhone app paints its status bar with the page's own background: never white, in either theme.

const bg = (page: import('@playwright/test').Page) =>
  page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor]);

test('the page behind the app is the app colour, light and dark', async ({ page }) => {
  await page.goto('plan');
  await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
  expect(await bg(page)).toEqual(['rgb(246, 244, 239)', 'rgb(246, 244, 239)']);
  await page.evaluate(() => localStorage.setItem('remeed-theme', 'dark'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
  expect(await bg(page)).toEqual(['rgb(11, 14, 28)', 'rgb(11, 14, 28)']);
});
