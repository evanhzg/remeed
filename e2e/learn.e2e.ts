import { expect, test } from './fixtures';

// Reminders that learn: a daily reminder done steadily at another time offers to move.
// 10:30 in Paris; the intake rings at 09:00 and was taken around 9:20 every day last week.
const day = (n: number) => `2027-01-${String(n).padStart(2, '0')}`;
const doneLog = [4, 5, 6, 7, 8, 9, 10, 11].map((d, i) => `${day(d)}T08:${['18', '20', '22', '19', '21', '20', '25', '17'][i]}:00.000Z`);

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-12T09:30:00Z') });
});

function seed(page: import('@playwright/test').Page, reminders: object[], moves: object[] = []) {
  return page.addInitScript(
    ({ reminders, moves }) => {
      if (localStorage.getItem('remeed-reminders')) return;
      localStorage.setItem(
        'remeed-v1',
        JSON.stringify({
          state: { items: [{ id: 'm', name: 'Vitamine D', icon: 'cube', unit: 'gélules', qty: 20, minQty: 2, leadDays: 7, createdAt: 1, type: 'medication' }], moves },
          version: 2,
        }),
      );
      localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders, dismissed: [] }, version: 1 }));
    },
    { reminders, moves },
  );
}

const pill = { id: 'r1', kind: 'custom', title: 'Vitamine D', time: '09:00', everyDays: 1, enabled: true, itemId: 'm', uses: 1, preset: 'med:m:09:00' };
const stored = (page: import('@playwright/test').Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

test('offers to move a reminder to the time it is really taken; moving changes only its time', async ({ page }) => {
  await seed(page, [{ ...pill, doneLog }]);
  await page.goto('plan');
  const offer = page.getByTestId('learn-offer');
  await expect(offer).toHaveText(/Vous le prenez souvent vers 9:20\. Déplacer le rappel\s\?/);
  await offer.getByRole('button', { name: 'Déplacer « Vitamine D » à 9:20' }).tap();
  await expect(page.getByTestId('undo-toast')).toContainText('Rappel déplacé à 9:20');
  await expect(offer).toHaveCount(0);
  const r = (await stored(page, 'remeed-reminders')).state.reminders[0];
  expect(r).toMatchObject({ ...pill, time: '09:20', doneLog });
});

test('moving can be undone', async ({ page }) => {
  await seed(page, [{ ...pill, doneLog }]);
  await page.goto('plan');
  await page.getByTestId('learn-offer').getByRole('button', { name: /Déplacer/ }).tap();
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  expect((await stored(page, 'remeed-reminders')).state.reminders[0].time).toBe('09:00');
  await expect(page.getByTestId('learn-offer')).toBeVisible();
});

test('"Non merci" is remembered', async ({ page }) => {
  await seed(page, [{ ...pill, doneLog }]);
  await page.goto('plan');
  await page.getByTestId('learn-offer').getByRole('button', { name: 'Non merci' }).tap();
  await expect(page.getByTestId('learn-offer')).toHaveCount(0);
  expect(await stored(page, 'remeed-learn')).toMatchObject({ state: { prefs: { declined: { r1: { time: '09:20', from: '09:00' } } } } });
  await page.reload();
  await expect(page.getByTestId('reminder-row').first()).toBeVisible();
  await expect(page.getByTestId('learn-offer')).toHaveCount(0);
  expect((await stored(page, 'remeed-reminders')).state.reminders[0].time).toBe('09:00');
});

test('learns from the doses taken out of the stock too, and shows on Today', async ({ page }) => {
  const moves = [4, 5, 6, 7, 8, 9, 10].map((d) => ({ id: `u${d}`, itemId: 'm', delta: -1, reason: 'use', at: Date.parse(`${day(d)}T08:40:00Z`), reminderId: 'r1', occurrence: `${day(d)} 09:00` }));
  await seed(page, [pill], moves);
  await page.goto('');
  await expect(page.getByTestId('reminder-row').filter({ hasText: 'Vitamine D' }).getByTestId('learn-offer')).toContainText('vers 9:40');
});

test('marking it done keeps the time it was done; no offer without a steady habit', async ({ page }) => {
  await seed(page, [{ ...pill, doneLog: doneLog.slice(-5) }]);
  await page.goto('');
  const row = page.getByTestId('reminder-row').filter({ hasText: 'Vitamine D' });
  await expect(row).toBeVisible();
  await expect(page.getByTestId('learn-offer')).toHaveCount(0);
  await row.getByRole('button', { name: 'Fait', exact: true }).tap();
  const r = (await stored(page, 'remeed-reminders')).state.reminders[0];
  expect(r.doneLog.slice(0, 5)).toEqual(doneLog.slice(-5));
  expect(r.doneLog[5]).toMatch(/^2027-01-12T09:3\d/);
});

test('not for a reminder every other day', async ({ page }) => {
  await seed(page, [{ ...pill, everyDays: 2, nextDue: day(12), doneLog }]);
  await page.goto('plan');
  await expect(page.getByTestId('reminder-row').first()).toBeVisible();
  await expect(page.getByTestId('learn-offer')).toHaveCount(0);
});
