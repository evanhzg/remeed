import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const WATER = { id: 'w', kind: 'custom', title: 'Boire de l’eau', time: '09:00', everyDays: 1, enabled: true };
const WALK = { id: 'm', kind: 'custom', title: 'Marcher', time: '10:00', everyDays: 1, enabled: true };
const saved = (page: Page) =>
  page.evaluate(() => {
    const { reminders } = JSON.parse(localStorage.getItem('remeed-reminders')!).state as { reminders: { id: string; lastDone?: string }[] };
    return Object.fromEntries(reminders.map((r) => [r.id, !!r.lastDone]));
  });
const done = async (page: Page, title: string) => {
  await page.getByTestId('reminder-row').filter({ hasText: title }).getByRole('button', { name: 'Fait', exact: true }).tap();
  await expect(page.getByTestId('done-today')).toContainText(title);
};

for (const told of [true, false]) {
  test(`the app open twice: what one tab does, the other keeps (${told ? 'both awake' : 'the other one asleep'})`, async ({ page, context }) => {
    // Asleep: a tab the browser put aside hears nothing of the other one.
    if (!told) await context.addInitScript(() => window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true));
    await context.addInitScript((list) => {
      if (!localStorage.getItem('remeed-reminders')) localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: list, dismissed: [] }, version: 1 }));
    }, [WATER, WALK]);
    await page.goto('plan');
    const other = await context.newPage();
    await other.goto(page.url());
    await expect(other.getByTestId('reminder-row').filter({ hasText: 'Boire' })).toBeVisible();

    await done(page, 'Boire de l’eau');
    if (!told) await other.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(other.getByTestId('done-today')).toContainText('Boire de l’eau');
    await done(other, 'Marcher');
    await expect.poll(() => saved(other)).toEqual({ w: true, m: true });
  });
}
