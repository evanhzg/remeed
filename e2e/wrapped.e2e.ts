import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

// Made-up data, away from midnight. Paris is UTC+1 in winter. Every title and name
// here holds "Zed": none may reach a shared picture.
const day = (n: number, month = '2026-11') => `${month}-${String(n).padStart(2, '0')}`;
const noon = (d: string) => new Date(`${d}T11:00:00Z`).getTime();

const stores = {
  'remeed-reminders': { state: { reminders: [{ id: 'p', kind: 'custom', title: 'Comprimé Zed', time: '08:00', everyDays: 1, enabled: true }], dismissed: [] }, version: 1 },
  'remeed-meeds': { state: { meeds: { spent: [], kept: Object.fromEntries([12, 13, 14, 15, 16, 17].map((n) => [`r:p:${day(n)}`, day(n)])) } }, version: 0 },
  'remeed-goals': {
    state: {
      goals: [{ id: 'g', title: 'Objectif Zed', accent: 'blue', createdAt: 0, updatedAt: 0 }],
      steps: [{ id: 's', goalId: 'g', title: 'Étape Zed', kind: 'check', done: true, doneAt: noon(day(13)), createdAt: 0, updatedAt: 0 }],
    },
    version: 1,
  },
  'remeed-days': { state: { days: { closed: [day(16), day(17), day(18)] }, push: null, seenWeek: null }, version: 0 },
  'remeed-diabetes': {
    state: {
      entries: [
        { id: 'c1', kind: 'carbs', value: 45, note: 'Repas Zed', at: `${day(12)}T11:00:00Z` },
        { id: 'c2', kind: 'carbs', value: 45, note: 'Repas Zed', at: `${day(14)}T11:00:00Z` },
        { id: 'g1', kind: 'glucose', value: 110, at: `${day(12)}T07:00:00Z` },
        { id: 'g2', kind: 'glucose', value: 240, at: `${day(13)}T07:00:00Z` },
        // Ten readings, half in range: fewer make no percentage.
        ...Array.from({ length: 8 }, (_, i) => ({ id: `g${i + 3}`, kind: 'glucose', value: i % 2 ? 240 : 110, at: `${day(15 + i)}T07:00:00Z` })),
      ],
    },
    version: 0,
  },
};

async function seed(page: Page, data: object = stores) {
  await page.addInitScript((all) => {
    if (localStorage.getItem('wrapped-seeded')) return;
    localStorage.setItem('wrapped-seeded', '1');
    for (const [k, v] of Object.entries(all)) localStorage.setItem(k, JSON.stringify(v));
  }, data);
}

const shown = (page: Page, id: string) => page.getByTestId(`wrapped-page-${id}`);
const bar = (page: Page) => page.getByRole('progressbar');

test.describe('the monthly card', () => {
  test('appears at the start of the month, opens the month, then goes', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-03T09:00:00Z') });
    await seed(page);
    await page.goto('./');
    const card = page.getByTestId('bubble-wrapped');
    await expect(card).toContainText('Votre mois de novembre');
    await card.tap();
    await expect(page).toHaveURL(/\/wrapped\?month=2026-11$/);
    await expect(shown(page, 'days')).toContainText('Vous notez depuis le 12 novembre');
    // Full screen: no tab bar under the pages.
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await button(page, 'Fermer').tap();
    await expect(page).not.toHaveURL(/wrapped/);
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: "Aujourd'hui" })).toBeVisible();
    await expect(card).toHaveCount(0);
  });

  test('waits for enough to be noted, and leaves after the 7th', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-08T09:00:00Z') });
    await seed(page);
    await page.goto('./');
    await expect(page.getByRole('heading', { name: "Aujourd'hui" })).toBeVisible();
    await expect(page.getByTestId('bubble-wrapped')).toHaveCount(0);
  });

  test('around the new year offers the beginnings, never called a year', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-27T09:00:00Z') });
    await seed(page);
    await page.goto('./');
    const card = page.getByTestId('bubble-wrapped');
    await expect(card).toContainText('2026, depuis le 12 novembre');
    await expect(card).not.toContainText('Votre année');
    await card.tap();
    await expect(page).toHaveURL(/\/wrapped\?year=2026$/);
    await expect(shown(page, 'days')).toContainText('Pas une année entière');
  });
});

test.describe('the pages', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-03T09:00:00Z') });
    await seed(page);
  });

  test('turn by buttons, keys, taps and swipes', async ({ page }) => {
    await page.goto('./wrapped?month=2026-11');
    await expect(bar(page)).toHaveAttribute('aria-valuenow', '1');
    await expect(bar(page)).toHaveAttribute('aria-valuemax', '7');
    await expect(button(page, 'Précédent')).toBeDisabled();
    await button(page, 'Suivant').tap();
    await expect(shown(page, 'reminders')).toContainText('6');
    await page.keyboard.press('ArrowRight');
    await expect(shown(page, 'habit')).toContainText('jours avec « Comprimé Zed »');
    await page.keyboard.press('ArrowLeft');
    await expect(shown(page, 'reminders')).toBeVisible();

    const { width, height } = page.viewportSize()!;
    await page.mouse.click(width * 0.8, height * 0.3);
    await expect(shown(page, 'habit')).toBeVisible();
    await page.mouse.click(width * 0.1, height * 0.3);
    await expect(shown(page, 'reminders')).toBeVisible();

    const swipe = async (from: number, to: number) => {
      await page.mouse.move(width * from, height * 0.4);
      await page.mouse.down();
      await page.mouse.move(width * to, height * 0.4, { steps: 8 });
      await page.mouse.up();
    };
    await swipe(0.8, 0.2);
    await expect(shown(page, 'habit')).toBeVisible();
    await swipe(0.2, 0.8);
    await expect(shown(page, 'reminders')).toBeVisible();

    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
    await expect(shown(page, 'end')).toContainText('Merci d’avoir pris soin de vous.');
    await expect(button(page, 'Suivant')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/$/);
  });

  test('keep the measures for after a tap, and never make a picture of them', async ({ page }) => {
    await page.goto('./wrapped?month=2026-11');
    await expect(shown(page, 'days')).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await expect(page.locator('body')).not.toContainText('dans votre cible');
      await button(page, 'Suivant').tap();
    }
    await expect(shown(page, 'end')).toBeVisible();
    await expect(shown(page, 'health')).toHaveCount(0);
    await button(page, 'Ajouter mes mesures').tap();
    await expect(shown(page, 'health')).toContainText('50%');
    await expect(shown(page, 'health')).toContainText('des mesures dans votre cible');
    await expect(button(page, 'Partager cette page')).toHaveCount(0);
    // Asked for each time.
    await page.reload();
    await expect(bar(page)).toHaveAttribute('aria-valuemax', '7');
  });

  test('without remeed design, the end thanks and says nothing of meeds', async ({ page }) => {
    await page.goto('./wrapped?month=2026-11');
    await expect(shown(page, 'days')).toBeVisible();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    await expect(shown(page, 'end')).toBeVisible();
    await expect(shown(page, 'end')).not.toContainText('meed');
  });

  test('share a picture of counts, without any title or name', async ({ page }) => {
    // Meeds, the figure of the last page, come with the plan.
    await page.addInitScript(() => localStorage.setItem('remeed-design', JSON.stringify({ look: null, plan: { active: true, until: null }, selling: false })));
    await page.addInitScript(() => {
      const w = window as unknown as { drawn: string[]; shared: string[] };
      w.drawn = [];
      w.shared = [];
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text: string, x: number, y: number) {
        w.drawn.push(text);
        fill.call(this, text, x, y);
      };
      Object.assign(navigator, {
        canShare: () => true,
        share: async (d: { files: File[] }) => void w.shared.push(...d.files.map((f) => `${f.name} ${f.type}`)),
      });
    });
    await page.goto('./wrapped?month=2026-11');
    await expect(shown(page, 'days')).toBeVisible();
    const words = () => page.evaluate(() => (window as unknown as { drawn: string[] }).drawn.join(' '));
    for (let i = 0; i < 7; i++) {
      await button(page, 'Partager cette page').tap();
      await expect.poll(() => page.evaluate(() => (window as unknown as { shared: string[] }).shared.length)).toBe(i + 1);
      if (i < 6) await page.keyboard.press('ArrowRight');
    }
    const text = await words();
    expect(text).toContain('remeed');
    expect(text).toContain('repas notés');
    expect(text).toContain('habitude');
    expect(text).not.toContain('Zed');
    expect(await page.evaluate(() => (window as unknown as { shared: string[] }).shared[0])).toBe('remeed-2026-11.png image/png');
  });

  test('say kindly that there is nothing for an empty month', async ({ page }) => {
    await page.goto('./wrapped?month=2026-08');
    await expect(page.getByTestId('wrapped-empty')).toContainText('Les mois calmes existent.');
    await expect(bar(page)).toHaveCount(0);
    await button(page, 'Fermer').last().tap();
    await expect(page).toHaveURL(/\/$/);
  });

  test('are found again from the week page and from Mes données', async ({ page }) => {
    await page.goto('./week');
    await page.getByTestId('wrapped-link').getByRole('button', { name: 'Revoir' }).tap();
    await expect(page).toHaveURL(/\/wrapped$/);
    await expect(page.getByText('2026 arrivera le 26 décembre.')).toBeVisible();
    await button(page, 'Novembre 2026').tap();
    await expect(shown(page, 'days')).toBeVisible();
    await page.goto('./settings/data');
    await expect(page.getByTestId('wrapped-link')).toBeVisible();
  });
});
