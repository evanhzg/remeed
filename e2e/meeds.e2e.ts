import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

/** `n` closed goal days already counted: 3 meeds each, made up. */
const seed = (page: Page, n: number, plan = false) =>
  page.addInitScript(([days, plan]) => {
    if (localStorage.getItem('meeds-seeded')) return;
    localStorage.setItem('meeds-seeded', '1');
    const kept: Record<string, string> = {};
    for (let i = 1; i <= days; i++) {
      const day = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      kept[`d:${day}`] = day;
    }
    localStorage.setItem('remeed-meeds', JSON.stringify({ state: { meeds: { spent: [], kept } }, version: 0 }));
    if (plan) localStorage.setItem('remeed-design', JSON.stringify({ look: null, plan: { active: true, until: null }, selling: false }));
  }, [n, plan] as const);
const accent = (page: Page) => button(page, 'Ajout rapide').evaluate((el) => [el, ...el.querySelectorAll('*')].map((x) => getComputedStyle(x).backgroundColor).filter((c) => c !== 'rgba(0, 0, 0, 0)').join(' '));

test('the counter leads to the page, which says how to earn', async ({ page }) => {
  // From Today: the gear, then the tile at the top.
  await page.goto('./');
  await button(page, 'Réglages').tap();
  await expect(page.getByTestId('settings-meeds')).toBeInViewport({ ratio: 1 });
  await page.getByRole('link', { name: '0 meed, Vos récompenses' }).tap();
  await expect(page).toHaveURL(/meeds$/);
  await expect(page.getByTestId('meeds-balance')).toContainText('0 meed');
  await expect(page.getByTestId('meeds-how')).toContainText('Un rappel fait');
  await expect(page.getByTestId('meeds-recent')).toContainText('Vos premières meeds');
  await expect(button(page, 'Ouvrir Lagon pour 60 meeds')).toBeDisabled();
});

test('a reminder done brings a meed, once', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-reminders')) return;
    localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: [{ id: 'water', kind: 'custom', title: 'Boire un verre', time: '00:01', everyDays: 1, enabled: true }], dismissed: [] }, version: 1 }));
  });
  await page.goto('./');
  await button(page, 'Fait').tap();
  await expect(page.getByTestId('meeds-pop')).toContainText('+1 meed');
  await page.goto('meeds');
  await expect(page.getByTestId('meeds-balance')).toContainText('1 meed');
  await page.reload();
  await expect(page.getByTestId('meeds-balance')).toContainText('1 meed');
});

test('meeds open a look for 30 days; when it ends the choice is kept, not drawn', async ({ page }) => {
  await seed(page, 21);
  await page.goto('meeds');
  await expect(page.getByTestId('meeds-balance')).toContainText('63 meeds');
  const usual = await accent(page);
  await button(page, 'Ouvrir Lagon pour 60 meeds').tap();
  await expect(page.getByTestId('meeds-balance')).toContainText('3 meeds');
  await expect(page.getByTestId('meeds-look-lagon')).toContainText("Ouverte jusqu'au");
  await expect.poll(() => accent(page)).not.toBe(usual);
  await page.reload();
  await expect.poll(() => accent(page)).not.toBe(usual);

  await page.evaluate(() => {
    const past = new Date(Date.now() - 1000).toISOString();
    const m = JSON.parse(localStorage.getItem('remeed-meeds')!);
    m.state.meeds.spent[0].until = past;
    localStorage.setItem('remeed-meeds', JSON.stringify(m));
    const d = JSON.parse(localStorage.getItem('remeed-design')!);
    d.unlocked[0].until = past;
    localStorage.setItem('remeed-design', JSON.stringify(d));
  });
  await page.reload();
  await expect(page.getByTestId('meeds-balance')).toContainText('3 meeds');
  await expect.poll(() => accent(page)).toBe(usual);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-design')!).look.colors)).toBe('lagon');
});

test('Réglages says when there are meeds to spend, and the design page leads to them', async ({ page }) => {
  await seed(page, 21, true);
  await page.goto('settings');
  await expect(page.getByRole('link', { name: '63 meeds, À dépenser' })).toBeVisible();
  await page.getByRole('link', { name: 'remeed design, Actif' }).tap();
  await page.getByTestId('meeds-link').tap();
  await expect(page.getByTestId('meeds-collection')).toBeVisible();
});

test('with remeed design: a piece is tried, opened for good, worn and put away', async ({ page }) => {
  await seed(page, 21, true);
  await page.goto('meeds');
  await expect(page.getByTestId('meeds-balance')).toContainText('63 meeds');
  await expect(page.getByTestId('meeds-looks')).toHaveCount(0);

  // Tried on the whole app, kept nowhere.
  await button(page, 'Constellation, 60 meeds').tap();
  await expect(page.locator('[data-ground="constellation"]').last()).toBeAttached();
  await page.reload();
  await expect(page.getByTestId('meeds-collection')).toContainText('0 sur 11');
  await expect(page.locator('[data-ground="constellation"]')).toHaveCount(0);

  // Too dear: tried all the same.
  await button(page, 'Aurore, 90 meeds').tap();
  await expect(page.locator('[data-halo="aurore"]').last()).toBeAttached();
  await expect(button(page, 'Ouvrir Aurore pour 90 meeds')).toBeDisabled();
  await expect(page.getByTestId('pieces-halo')).toContainText('Encore 27 meeds.');

  await button(page, 'Écailles, 60 meeds').tap();
  await button(page, 'Ouvrir Écailles pour 60 meeds').tap();
  await expect(page.getByTestId('meeds-balance')).toContainText('3 meeds');
  await expect(button(page, 'Écailles, À vous')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('meeds-collection')).toContainText('1 sur 11');

  // Kept on every page; the halo that was only tried is gone.
  await page.goto('./');
  await expect(page.locator('[data-ground="ecailles"]').first()).toBeAttached();
  await expect(page.locator('[data-halo]')).toHaveCount(0);

  await page.goto('design');
  await expect(page.getByTestId('look-editor')).toContainText('Motif en place : Écailles');
  await button(page, 'Points').tap();
  await expect(page.locator('[data-ground="ecailles"]')).toHaveCount(0);
  await page.goto('meeds');
  await button(page, 'Écailles, À vous').tap();
  await expect(page.locator('[data-ground="ecailles"]').last()).toBeAttached();
  await expect(page.getByTestId('meeds-balance')).toContainText('3 meeds');
});

test('trying a piece ends when another page is opened', async ({ page }) => {
  await seed(page, 21, true);
  await page.goto('meeds');
  await button(page, 'Confettis, 60 meeds').tap();
  await expect(page.locator('[data-ground="confettis"]').last()).toBeAttached();
  await button(page, 'Titres, angles et fond').tap();
  await expect(page.getByTestId('look-editor')).toBeVisible();
  await expect(page.locator('[data-ground="confettis"]')).toHaveCount(0);
});

test('when remeed design ends, the pieces are kept but not drawn', async ({ page }) => {
  await seed(page, 21);
  await page.addInitScript(() => {
    const at = '2026-12-01T00:00:00.000Z';
    const m = JSON.parse(localStorage.getItem('remeed-meeds')!);
    m.state.pieces = [{ id: 'carnet', at, cost: 60 }];
    localStorage.setItem('remeed-meeds', JSON.stringify(m));
    localStorage.setItem('remeed-design', JSON.stringify({ look: null, extra: { motif: 'carnet' }, plan: { active: false, until: null }, selling: false }));
  });
  await page.goto('meeds');
  await expect(page.getByTestId('meeds-balance')).toContainText('3 meeds');
  await expect(page.getByTestId('design-link')).toContainText('La pièce que vous avez ouverte est gardée');
  await expect(page.locator('[data-ground="points"]').last()).toBeAttached();
  await expect(page.locator('[data-ground="carnet"]')).toHaveCount(0);
});
