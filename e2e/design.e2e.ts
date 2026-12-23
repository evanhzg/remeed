import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

const seed = (page: Page, saved: object) =>
  page.addInitScript((s) => {
    if (localStorage.getItem('design-seeded')) return;
    localStorage.setItem('design-seeded', '1');
    localStorage.setItem('remeed-design', JSON.stringify(s));
  }, saved);
const PLAN = { look: null, plan: { active: true, until: null }, selling: false };
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
/** The accent as drawn on the round + button. */
const accent = (page: Page) => button(page, 'Ajout rapide').evaluate((el) => [el, ...el.querySelectorAll('*')].map((x) => getComputedStyle(x).backgroundColor).filter((c) => c !== 'rgba(0, 0, 0, 0)').join(' '));

test('without the plan: looks can be tried, nothing is kept, nothing is sold yet', async ({ page }) => {
  await page.goto('settings/look');
  const usual = await accent(page);
  await page.getByTestId('design-link').tap();
  await expect(page).toHaveURL(/design$/);
  await expect(page.getByRole('heading', { name: 'remeed design' })).toBeVisible();
  await expect(page.getByTestId('design-state')).toContainText('4,99 € par an');
  await expect(page.getByTestId('design-state')).toContainText('Bientôt disponible');
  await expect(button(page, 'Commander avec obligation de paiement')).toHaveCount(0);
  await button(page, 'Prune').tap();
  await expect.poll(() => accent(page)).not.toBe(usual);
  await button(page, 'Machine').tap();
  await expect(button(page, 'Appliquer')).toHaveCount(0);
  await button(page, 'Retour').tap();
  await expect(page.getByTestId('look-editor')).toHaveCount(0);
  await expect.poll(() => accent(page)).toBe(usual);

  // The order and the tiles are offered, not given.
  await page.goto('settings/today');
  await expect(page.getByRole('switch', { name: 'Stock' })).toBeVisible();
  await expect(button(page, 'Stock en tuile')).toHaveCount(0);
  await expect(page.getByTestId('design-link')).toContainText('Avec remeed design');
});

test('with the plan: the look is kept, titles and corners after a restart', async ({ page }) => {
  await seed(page, PLAN);
  await page.goto('design');
  await expect(page.getByTestId('design-state')).toContainText('sans date de fin');
  const usual = await accent(page);
  await button(page, 'Lagon').tap();
  await expect.poll(() => accent(page)).not.toBe(usual);
  const lagoon = await accent(page);
  await button(page, 'Sobres').tap();
  await button(page, 'Nets').tap();
  await button(page, 'Appliquer').tap();
  await expect(button(page, 'Appliquer')).toHaveCount(0);
  await page.goto('./');
  const title = page.getByRole('heading', { name: "Aujourd'hui" }).first();
  await expect(title).toHaveCSS('font-family', /Inter/);
  expect(await accent(page)).toBe(lagoon);
});

test('with the plan: Today in my order, with tiles', async ({ page }) => {
  await seed(page, { ...PLAN, plan: { active: true, until: inDays(3) } });
  await page.goto('settings/today');
  await button(page, 'Stock en tuile').tap();
  await button(page, 'Objectifs en tuile').tap();
  for (let i = 0; i < 6; i++) await button(page, 'Monter Stock').tap();
  for (let i = 0; i < 5; i++) await button(page, 'Monter Objectifs').tap();
  await expect(button(page, 'Stock en tuile')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await page.goto('./');
  const tiles = page.getByTestId('today-tiles');
  await expect(tiles.getByRole('link')).toHaveCount(2);
  const [row, glucose] = await Promise.all([tiles.boundingBox(), page.getByTestId('glucose-panel').boundingBox()]);
  expect(row!.y).toBeLessThan(glucose!.y);
  await page.getByTestId('tile-goals').tap();
  await expect(page).toHaveURL(/plan/);
});

test('with the plan: ready-made layouts, more on one screen, and lines that open in place', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date('2027-01-12T20:00:00Z') }); // 21:00 in Paris
  await seed(page, PLAN);
  await page.addInitScript(() => {
    if (localStorage.getItem('today-seeded')) return;
    localStorage.setItem('today-seeded', '1');
    const at = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    const put = (k: string, state: object, version = 0) => localStorage.setItem(k, JSON.stringify({ state, version }));
    put('remeed-diabetes', { entries: [120, 140, 110].map((value, i) => ({ id: `g${i}`, kind: 'glucose', at: at(i + 1), value })) });
    put('remeed-care', { care: { conditions: ['diabetes'], measures: ['mood'], custom: [] }, tracks: [] });
    put('remeed-reminders', { reminders: [{ id: 'w', kind: 'custom', title: 'Boire un verre', time: '00:01', everyDays: 1, enabled: true }], dismissed: [] }, 1);
  });
  await page.goto('settings/today');
  await expect(button(page, 'Cartes')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Mosaïque').tap();
  await page.goto('./');
  await expect(page.getByTestId('today-tiles').getByRole('link')).toHaveCount(7);
  // Every tile above the bar, without scrolling.
  const bar = (await page.getByRole('tablist').boundingBox())!.y;
  const last = (await page.getByTestId('tile-stock').boundingBox())!;
  expect(last.y + last.height).toBeLessThan(bar);
  // The end of the day waits behind its pin.
  await expect(page.getByTestId('evening-wrap')).toHaveCount(0);
  await page.getByTestId('evening-pin').tap();
  await expect(page.getByTestId('evening-wrap')).toBeVisible();
  await page.getByTestId('evening-wrap').getByRole('button', { name: 'Clôturer la journée' }).tap();
  await expect(page.getByTestId('evening-pin')).toHaveCount(0);
  await expect(page.getByTestId('evening-wrap')).toHaveCount(0);
  await expect(page.getByTestId('day-closed')).toBeVisible();

  await page.goto('settings/today');
  await button(page, 'Lignes').tap();
  await page.reload();
  await expect(button(page, 'Lignes')).toHaveAttribute('aria-pressed', 'true');
  await page.goto('./');
  await expect(page.getByTestId('today-lines').getByTestId(/^line-/)).toHaveCount(6);
  await page.getByTestId('line-reminders').tap();
  await expect(page).not.toHaveURL(/plan/);
  await page.getByTestId('today-line-open').getByRole('button', { name: 'Fait' }).tap();
  await expect(page.getByTestId('line-reminders')).toContainText('Rien');
  await expect(page.getByTestId('today-line-open')).toHaveCount(0);
  await page.getByTestId('line-care').tap();
  await expect(page.getByTestId('care-today')).toBeVisible();

  // One block changed: one's own mix.
  await page.goto('settings/today');
  await button(page, 'Rappels en carte').tap();
  await expect(page.getByTestId('today-presets')).toContainText('Votre propre mélange');
  await expect(button(page, 'Lignes')).toHaveAttribute('aria-pressed', 'false');
});

test('an ended plan: back to the usual look and order, and the choices are not lost', async ({ page }) => {
  await seed(page, { look: { colors: 'prune', titles: 'machine', corners: 'nets', ground: 'uni' }, plan: { active: true, until: inDays(-1) }, selling: true });
  await page.addInitScript(() => localStorage.setItem('remeed-today', JSON.stringify({ state: { layout: { order: ['stock', 'glucose'], hidden: ['goals'], tiles: ['stock'] } }, version: 0 })));
  await page.goto('./');
  await expect(page.getByRole('heading', { name: "Aujourd'hui" }).first()).toHaveCSS('font-family', /Outfit/);
  await expect(page.getByTestId('glucose-panel')).toBeVisible();
  await expect(page.getByTestId('today-tiles')).toHaveCount(0);
  await page.goto('design');
  // The server says it is on sale, but the app doesn't know who sells: no order.
  await expect(page.getByTestId('design-state')).toContainText('Bientôt disponible');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-design')!).look.colors);
  expect(saved).toBe('prune');
});

test('the legal texts can be read before the set-up, and say they are a draft', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('remeed-nav-prefs'));
  await page.goto('legal');
  await expect(page.getByTestId('legal-draft')).toBeVisible();
  await expect(page.getByText('Renoncer au contrat ici')).toBeVisible();
  await button(page, 'Vos données').tap();
  await expect(page.getByText(/réclamation à la CNIL/)).toBeVisible();
  await expect(page).toHaveURL(/legal/);
});
