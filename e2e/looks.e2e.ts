import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

// Seasons, the custom accent and the tint that follows the range (lib/look.ts).

const NOW = '2027-01-12T12:00:00.000Z';
const PLAN = { look: null, plan: { active: true, until: null }, selling: false };

async function seed(page: Page, design: object, minutesAgo?: number, value = 120) {
  await page.clock.install({ time: new Date(NOW) });
  await page.addInitScript(
    ([d, entries]) => {
      if (localStorage.getItem('looks-seeded')) return;
      localStorage.setItem('looks-seeded', '1');
      localStorage.setItem('remeed-design', d);
      if (entries) localStorage.setItem('remeed-diabetes', entries);
    },
    [JSON.stringify(design), minutesAgo === undefined ? '' : JSON.stringify({ state: { entries: [{ id: 'g1', at: new Date(Date.parse(NOW) - minutesAgo * 60_000).toISOString(), kind: 'glucose', value }] }, version: 0 })] as const,
  );
}
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-design') ?? '{}'));
const accent = (page: Page) => button(page, 'Ajout rapide').evaluate((el) => [el, ...el.querySelectorAll('*')].map((x) => getComputedStyle(x).backgroundColor).filter((c) => c !== 'rgba(0, 0, 0, 0)').join(' '));
const tinted = (page: Page) => page.locator('[data-backdrop][data-tint]');

test('a season and an accent: chosen, kept after a reload, and put away again', async ({ page }) => {
  await seed(page, PLAN);
  await page.goto('./');
  const usual = await accent(page);
  await page.goto('design');
  await button(page, 'Automne').tap();
  await expect(page.locator('[data-ground="automne"]').last()).toBeAttached();
  await expect.poll(() => accent(page)).not.toBe(usual);
  const autumn = await accent(page);
  await button(page, 'Lagon').tap();
  await expect.poll(() => accent(page)).not.toBe(autumn);
  await button(page, 'Au fil des saisons').tap();
  await expect(page.getByTestId('look-seasons')).toContainText("En ce moment : l’hiver");
  await button(page, 'Framboise').tap();
  await expect.poll(async () => (await saved(page)).extra).toEqual({ season: 'auto', accent: 355 });
  const chosen = await accent(page);

  await page.reload();
  await expect(button(page, 'Au fil des saisons')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Framboise')).toHaveAttribute('aria-pressed', 'true');
  await page.goto('./');
  await expect(page.locator('[data-ground="hiver"]').first()).toBeAttached();
  expect(await accent(page)).toBe(chosen);

  await page.goto('design');
  await button(page, "Revenir à l’allure habituelle").tap();
  await expect.poll(() => accent(page)).toBe(usual);
  await expect(page.locator('[data-ground="hiver"]')).toHaveCount(0);
});

test('without the plan: tried only, and a kept choice is not drawn', async ({ page }) => {
  await seed(page, { ...PLAN, plan: { active: false, until: null }, extra: { season: 'ete', accent: 310, rangeTint: true } }, 2);
  await page.goto('./');
  await expect(page.getByTestId('last-glucose')).toBeVisible();
  await expect(page.locator('[data-ground="points"]').first()).toBeAttached();
  await expect(tinted(page)).toHaveCount(0);
  const usual = await accent(page);
  await page.goto('design');
  await button(page, 'Printemps').tap();
  await expect.poll(() => accent(page)).not.toBe(usual);
  await button(page, 'Retour').tap();
  await page.goto('./');
  await expect.poll(() => accent(page)).toBe(usual);
  expect((await saved(page)).extra).toEqual({ season: 'ete', accent: 310, rangeTint: true });
});

test('the tint: off until chosen, and gone as soon as the reading is 15 minutes old', async ({ page }) => {
  await seed(page, PLAN, 13, 60);
  await page.goto('./');
  await expect(page.getByTestId('last-glucose')).toHaveText('60');
  await expect(tinted(page)).toHaveCount(0);

  await page.goto('design');
  const tint = page.getByRole('switch', { name: 'Une teinte selon ma glycémie' });
  await expect(tint).toContainText('fiez-vous aux chiffres');
  await tint.tap();
  await expect(tint).toHaveAttribute('aria-checked', 'true');
  await page.goto('./');
  await expect(tinted(page)).toHaveAttribute('data-tint', 'low');
  // Today only.
  await page.goto('stock');
  await expect(tinted(page)).toHaveCount(0);
  await page.goto('./');
  await expect(tinted(page)).toHaveCount(1);
  await page.clock.fastForward('02:00');
  await expect(tinted(page)).toHaveCount(0);
});

test('the tint: an old reading gives none', async ({ page }) => {
  await seed(page, { ...PLAN, extra: { rangeTint: true } }, 16);
  await page.goto('./');
  await expect(page.getByTestId('last-glucose')).toHaveText('120');
  await expect(tinted(page)).toHaveCount(0);
});
