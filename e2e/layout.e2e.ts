import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

/** The rows as the eye reads them: they keep their place in the page and are numbered by position. */
const order = async (page: Page) => (await page.getByTestId('reorder-row').allInnerTexts()).map((r) => /(\d+)\s+(.+)/.exec(r)!).sort((a, b) => +a[1] - +b[1]).map((m) => m[2].trim());

test('hiding a block on Today keeps it hidden, and brings it back', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('Glycémie').first()).toBeVisible();
  await button(page, 'Modifier cette page').tap();
  await expect(page).toHaveURL(/settings\/today$/);
  const glucose = page.getByRole('switch', { name: 'Glycémie' });
  await expect(glucose).toHaveAttribute('aria-checked', 'true');
  await glucose.tap();
  await expect(glucose).toHaveAttribute('aria-checked', 'false');
  await page.reload();
  await expect(glucose).toHaveAttribute('aria-checked', 'false');
  await page.goto('./');
  await expect(button(page, 'Modifier cette page')).toBeVisible();
  await expect(page.getByTestId('glucose-panel')).toHaveCount(0);
  await page.goto('settings');
  await expect(page.getByRole('link', { name: "Page Aujourd'hui, 1 bloc masqué" })).toBeVisible();
  await page.goto('settings/today');
  await glucose.tap();
  await page.goto('./');
  await expect(page.getByTestId('glucose-panel')).toBeVisible();
});

test('the widget shows what was chosen, in the chosen order', async ({ page }) => {
  await page.goto('settings/widget');
  const card = page.getByTestId('widget-choices');
  await expect(card.getByRole('button', { name: 'Glycémie et courbe', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // Nothing is noted by this person: no check-in to offer.
  await expect(card.getByRole('button', { name: 'Point du jour à faire', exact: true })).toHaveCount(0);
  await card.getByRole('button', { name: "Étapes d'objectifs", exact: true }).tap();
  await card.getByRole('button', { name: 'Monter Stock bas', exact: true }).tap();
  await expect.poll(() => order(page)).toEqual(['Stock bas', 'Rappels']);
  await card.getByRole('button', { name: 'Sombre', exact: true }).tap();
  await card.getByRole('button', { name: 'Discret', exact: true }).tap();
  await page.reload();
  await expect(card.getByRole('button', { name: 'Discret', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-widget')!).state.prefs);
  expect(saved).toEqual({ show: ['glucose', 'basal', 'pump', 'stock', 'next'], look: 'dark', discreet: true });
});

test('hidden blocks never hide the recheck after a low, nor the hand held out on hard days', async ({ page }) => {
  await page.addInitScript(() => {
    const at = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    const put = (k: string, state: object) => localStorage.setItem(k, JSON.stringify({ state, version: 0 }));
    put('remeed-today', { layout: { order: ['stock'], hidden: ['glucose', 'care'] } });
    put('remeed-diabetes', { entries: [{ id: 'e', kind: 'glucose', at: at(0), value: 58 }], recheckAt: new Date(Date.now() + 600_000).toISOString() });
    put('remeed-care', { care: { conditions: ['diabetes', 'depression'], measures: ['mood'], custom: [] }, tracks: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ id: `k${d}`, kind: 'check', at: at(d * 24), values: { mood: 1 } })) });
  });
  await page.goto('./');
  await expect(button(page, 'Mesurer')).toBeVisible();
  await expect(page.getByTestId('low-spell')).toBeVisible();
  await expect(page.getByTestId('glucose-panel')).toHaveCount(0);
  await expect(page.getByTestId('care-today')).toHaveCount(0);
});
