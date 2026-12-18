import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

/** `n` closed goal days already counted: 3 meeds each, made up. */
const seed = (page: Page, n: number) =>
  page.addInitScript((days) => {
    if (localStorage.getItem('meeds-seeded')) return;
    localStorage.setItem('meeds-seeded', '1');
    const kept: Record<string, string> = {};
    for (let i = 1; i <= days; i++) {
      const day = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      kept[`d:${day}`] = day;
    }
    localStorage.setItem('remeed-meeds', JSON.stringify({ state: { meeds: { spent: [], kept } }, version: 0 }));
  }, n);
const accent = (page: Page) => button(page, 'Ajout rapide').evaluate((el) => [el, ...el.querySelectorAll('*')].map((x) => getComputedStyle(x).backgroundColor).filter((c) => c !== 'rgba(0, 0, 0, 0)').join(' '));

test('the counter leads to the page, which says how to earn', async ({ page }) => {
  await page.goto('settings/look');
  await page.getByTestId('meeds-link').tap();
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
