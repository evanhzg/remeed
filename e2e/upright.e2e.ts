import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';

// An installed phone app on its side asks to be turned upright (components/TurnUpright.tsx).

const message = (page: Page) => page.getByTestId('turn-upright');
const installed = (page: Page) => page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true }));

test('installed app: the message on its side, gone once upright, typed text kept', async ({ page }) => {
  await installed(page);
  await page.goto('log');
  const upright = page.viewportSize()!;
  const note = page.getByRole('textbox').first();
  await note.fill('112');
  await expect(message(page)).toHaveCount(0);

  await page.setViewportSize({ width: upright.height, height: upright.width });
  await expect(message(page)).toHaveText('Redressez votre téléphone');
  await expect(page.getByRole('dialog', { name: 'Redressez votre téléphone' })).toBeVisible();

  await page.setViewportSize(upright);
  await expect(message(page)).toHaveCount(0);
  await expect(note).toHaveValue('112');
});

test('a browser tab on its side is left alone', async ({ page }) => {
  await page.goto('plan');
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: height, height: width });
  await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
  await expect(message(page)).toHaveCount(0);
});

test.describe('installed on a computer', () => {
  test.use({ viewport: { width: 1280, height: 720 }, isMobile: false, hasTouch: false });
  test('a wide screen keeps its desktop layout', async ({ page }) => {
    await installed(page);
    await page.goto('plan');
    await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
    await expect(message(page)).toHaveCount(0);
  });
});

test.describe('installed on a tablet', () => {
  test.use({ viewport: { width: 1180, height: 820 } });
  test('a tablet on its side is left alone', async ({ page }) => {
    await installed(page);
    await page.goto('plan');
    await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
    await expect(message(page)).toHaveCount(0);
  });
});

test.describe('installed on a large phone', () => {
  // 932 wide on its side: past the desktop breakpoint.
  test.use({ viewport: { width: 430, height: 932 }, guest: true });
  test('turning it keeps what was typed in Réglages', async ({ page }) => {
    await installed(page);
    await page.goto('settings/account');
    const email = page.getByRole('textbox').first();
    await email.fill('camille@example.org');
    await page.setViewportSize({ width: 932, height: 430 });
    await expect(message(page)).toBeVisible();
    await page.setViewportSize({ width: 430, height: 932 });
    await expect(message(page)).toHaveCount(0);
    await expect(email).toHaveValue('camille@example.org');
  });
});

test('split screen on an upright phone is left alone', async ({ page }) => {
  await installed(page);
  await page.addInitScript(() => Object.defineProperty(screen, 'orientation', { configurable: true, get: () => Object.assign(new EventTarget(), { type: 'portrait-primary' }) }));
  await page.setViewportSize({ width: 412, height: 400 });
  await page.goto('plan');
  await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
  await expect(message(page)).toHaveCount(0);
});
