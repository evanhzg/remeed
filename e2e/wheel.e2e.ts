import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

// The numbers of an entry: a ruler to slide, a number to type. Made-up data.

type Saved = { kind: string; value: number; insulin?: string };
const entries = (page: Page): Promise<Saved[]> => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-diabetes') ?? '{}').state?.entries ?? []);
/** Slides the ruler by `px`, as a finger does. */
const slide = (page: Page, px: number) =>
  page.getByTestId('wheel-ruler').evaluate((el, by) => {
    el.dispatchEvent(new Event('touchstart'));
    el.scrollLeft += by;
    el.addEventListener('scroll', () => el.dispatchEvent(new Event('touchend')), { once: true });
  }, px);
const at = (page: Page) => page.getByTestId('wheel-ruler').evaluate((el) => Math.round(el.scrollLeft));

test('nothing is entered until the ruler moves; it slides, steps and clears', async ({ page }) => {
  await page.goto('log?focus=insulin');
  const units = field(page, 'Insuline (U)');
  await expect(units).toHaveValue('');
  await button(page, 'Rapide').tap();
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  // Half a unit every 24 points, and it settles on a line.
  await slide(page, 9 * 24 + 7);
  await expect(units).toHaveValue('4,5');
  await expect.poll(() => at(page)).toBe(9 * 24);
  await button(page, 'Insuline : un peu plus').tap();
  await expect(units).toHaveValue('5');
  await button(page, 'Insuline : un peu moins').tap();
  await expect(units).toHaveValue('4,5');
  await expect.poll(() => at(page)).toBe(9 * 24);
  await button(page, 'Effacer Insuline').tap();
  await expect(units).toHaveValue('');
  await expect.poll(() => at(page)).toBe(0);
  await expect(button(page, 'Enregistrer')).toBeDisabled();
});

test('a number typed between two lines stays as typed, and the ruler goes to it', async ({ page }) => {
  await page.goto('log?focus=insulin');
  await button(page, 'Rapide').tap();
  await field(page, 'Insuline (U)').fill('4,6');
  await expect.poll(() => at(page)).toBe(9 * 24);
  await page.waitForTimeout(400);
  await expect(field(page, 'Insuline (U)')).toHaveValue('4,6');
  await button(page, 'Enregistrer').tap();
  await expect.poll(() => entries(page)).toMatchObject([{ kind: 'insulin', value: 4.6 }]);
});

test('each part has its own page, and all are saved together', async ({ page }) => {
  await page.goto('log?focus=glucose');
  await expect(field(page, 'Glycémie (mg/dL)')).toBeVisible();
  for (const other of ['Glucides (g)', 'Insuline (U)']) await expect(field(page, other)).toHaveCount(0);
  await slide(page, 22 * 9);
  await expect(field(page, 'Glycémie (mg/dL)')).toHaveValue('142');
  await expect(page.getByTestId('wheel')).toContainText('Dans la cible');
  await button(page, 'Repas').tap();
  await expect(button(page, 'Glycémie, 142 mg/dL')).toBeVisible();
  await slide(page, 45 * 12);
  await expect(field(page, 'Glucides (g)')).toHaveValue('45');
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await entries(page)).map((e) => [e.kind, e.value])).toEqual(expect.arrayContaining([['glucose', 142], ['carbs', 45]]));
});

test('a tap on the number writes it', async ({ page }) => {
  await page.goto('log?focus=carbs');
  const box = (await page.getByTestId('wheel-ruler').boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + 40);
  await expect(field(page, 'Glucides (g)')).toBeFocused();
});
