import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

// Made-up data. Paris is UTC+1 in December.
const reminders = [
  // Noted at 08:10 Paris: on time.
  { id: 'pill', kind: 'custom', title: 'Comprimé', time: '08:00', everyDays: 1, enabled: true, preset: 'med:x:08:00', lastDone: '2026-12-15T07:10:00Z' },
  { id: 'caps', kind: 'custom', title: 'Gélule', time: '21:00', everyDays: 1, enabled: true, preset: 'med:y:21:00' },
  { id: 'dent', kind: 'appointment', title: 'Dentiste', practitioner: 'Dr Exemple', at: '2026-12-17T09:30:00Z', enabled: true },
];
const days = {
  closed: ['2026-12-08', '2026-12-09', '2026-12-12', '2026-12-13', '2026-12-14'],
  doses: {
    '2026-12-13': { planned: 2, taken: 2, onTime: 2 },
    '2026-12-14': { planned: 2, taken: 1, onTime: 1 },
    '2026-12-06': { planned: 2, taken: 1, onTime: 1 },
  },
};

async function seed(page: Page, opts: { reminders?: object[]; days?: object | null; entries?: object[] } = {}) {
  await page.addInitScript(
    ([r, d, e]) => {
      if (localStorage.getItem('day-week-seeded')) return;
      localStorage.setItem('day-week-seeded', '1');
      localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: r, dismissed: [] }, version: 1 }));
      localStorage.setItem('remeed-days', JSON.stringify({ state: { days: d, push: null, seenWeek: null }, version: 0 }));
      localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: e }, version: 0 }));
    },
    [opts.reminders ?? reminders, opts.days === undefined ? days : opts.days, opts.entries ?? []] as const,
  );
}
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-days')!).state);

test.describe('the evening wrap-up', () => {
  test('sums up the day, closes it to one quiet line, and reopens', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-15T19:30:00Z') }); // Tuesday, 20:30 in Paris
    await seed(page, { entries: [{ id: 'g1', kind: 'glucose', at: '2026-12-15T08:00:00Z', value: 110 }, { id: 'g2', kind: 'glucose', at: '2026-12-15T12:00:00Z', value: 220 }] });
    await page.goto('./');
    await page.getByTestId('bubble-evening').tap();
    const wrap = page.getByTestId('evening-wrap');
    await expect(wrap).toContainText('Votre journée');
    await expect(wrap.getByTestId('wrap-doses')).toContainText('1 prise notée sur 2');
    await expect(wrap.getByTestId('wrap-doses')).toContainText('1 encore à venir');
    await expect(wrap.getByTestId('wrap-glucose')).toContainText('1 mesure sur 2 dans la cible');
    await expect(wrap.getByTestId('wrap-tomorrow')).toContainText('Demain 08:00 · Comprimé');
    await expect(wrap).toContainText('Journée clôturée 5 jours sur 7');
    await expect(wrap).toContainText("Prises à l'heure 1 jour sur 2");
    // No weekly card on a Tuesday.
    await expect(page.getByTestId('bubble-week')).toHaveCount(0);

    // Closed: the panel goes back into its bubble, and Today says so.
    await button(page, 'Clôturer la journée').tap();
    await expect(page.getByTestId('evening-wrap')).toHaveCount(0);
    await expect(page).not.toHaveURL(/evening/);
    await expect(page.getByTestId('bubble-evening')).toHaveCount(0);
    await expect(page.getByTestId('day-closed')).toContainText('Journée clôturée. Bonne soirée.');
    await expect.poll(async () => (await stored(page)).days.closed).toContain('2026-12-15');
    // Today's doses are counted for the week.
    expect((await stored(page)).days.doses['2026-12-15']).toEqual({ planned: 2, taken: 1, onTime: 1 });

    await page.reload();
    await expect(page.getByTestId('day-closed')).toBeVisible();
    await button(page, 'Rouvrir').tap();
    await expect(page.getByTestId('bubble-evening')).toBeVisible();
  });

  test('waits for the evening, and for a day with something in it', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-15T16:00:00Z') }); // 17:00 in Paris
    await seed(page);
    await page.goto('./');
    await expect(page.getByRole('heading', { name: "Aujourd'hui" })).toBeVisible();
    await expect(page.getByTestId('bubble-evening')).toHaveCount(0);
    await page.clock.setSystemTime(new Date('2026-12-15T18:01:00Z'));
    await page.clock.runFor(61_000);
    await expect(page.getByTestId('bubble-evening')).toBeVisible();
  });

  test('says nothing on an empty day', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-15T19:30:00Z') });
    await seed(page, { reminders: [], days: null });
    await page.goto('./');
    await expect(page.getByRole('heading', { name: "Aujourd'hui" })).toBeVisible();
    await expect(page.getByTestId('bubble-evening')).toHaveCount(0);
  });
});

test.describe('the week', () => {
  test('a card on Monday opens the review, then goes', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-14T09:00:00Z') }); // Monday, 10:00 in Paris
    // No dose today: today's count is 0 of 0, the week's is 13 December's 2 of 2.
    await seed(page, { reminders: [reminders[2]] });
    await page.goto('./');
    await page.getByRole('link', { name: 'Voir la semaine' }).tap();
    await expect(page).toHaveURL(/\/week$/);
    await expect(page.getByTestId('week-doses')).toContainText("100 % des prises notées ces 7 jours, 50 % les 7 jours d'avant.");
    await expect(page.getByTestId('week-closed')).toContainText('5 / 7');
    await expect(page.getByTestId('week-closed')).toContainText("Clôturée 5 jours sur 7, 0 la semaine d'avant.");
    await expect(page.getByTestId('week-appointments')).toContainText('1 rendez-vous dans les 7 jours.');
    await expect(page.getByTestId('week-appointments')).toContainText('Dentiste — Dr Exemple');
    await expect(page.getByTestId('week-runout')).toContainText('Rien ne devrait manquer dans les 7 jours.');
    await expect(page.getByText('Un résumé de ce qui a été noté. Pas un avis médical.')).toBeVisible();

    await page.goto('./');
    await expect(page.getByRole('heading', { name: "Aujourd'hui" })).toBeVisible();
    await expect(page.getByTestId('bubble-week')).toHaveCount(0);
  });

  test('opens from Suivi any day', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-15T09:00:00Z') });
    await seed(page);
    await page.goto('follow?view=tools');
    await button(page, 'Votre semaine').tap();
    await expect(page).toHaveURL(/\/week$/);
    await expect(page.getByTestId('week-closed')).toBeVisible();
  });
});

test('the evening and weekly pushes can be switched off, and the time chosen', async ({ page }) => {
  await page.goto('settings/push');
  const card = page.getByTestId('day-push');
  await expect(card).toContainText('Journée et semaine');
  const time = card.getByRole('textbox', { name: 'Heure' });
  await expect(time).toHaveValue('21:00');
  await time.fill('2030');
  await expect.poll(async () => (await stored(page)).push).toEqual({ evening: true, time: '20:30', weekly: true });
  await card.getByRole('button', { name: 'Le dimanche à 18:00 : votre semaine' }).tap();
  await card.getByRole('button', { name: 'Le soir : clôturer la journée' }).tap();
  await expect(time).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).push).toEqual({ evening: false, time: '20:30', weekly: false });
});
