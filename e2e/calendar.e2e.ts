import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-12T09:00:00Z') })); // Tuesday, 10:00 in Paris

const at = (iso: string) => new Date(iso).toISOString();
async function seed(page: Page) {
  await page.addInitScript(
    ([reminders, goals]) => {
      localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders, dismissed: [] }, version: 1 }));
      localStorage.setItem('remeed-goals', JSON.stringify({ state: goals, version: 1 }));
    },
    [
      [
        { id: 'pill', kind: 'custom', title: 'Comprimé', time: '09:00', everyDays: 1, enabled: true },
        { id: 'eye', kind: 'appointment', title: 'Ophtalmologue', practitioner: 'Dr Martin', at: at('2027-01-20T09:30:00Z'), enabled: true },
        { id: 'rx', kind: 'custom', title: 'Ordonnance', nextDue: '2027-01-15', enabled: true },
      ],
      {
        goals: [{ id: 'run', title: 'Semi-marathon', accent: 'sage', target: '2027-01-31', createdAt: 0, updatedAt: 0 }],
        steps: [{ id: 's1', goalId: 'run', title: 'Sortie longue', kind: 'check', due: '2027-01-17', createdAt: 0, updatedAt: 0 }],
      },
    ] as const,
  );
}
const day = (page: Page) => page.getByTestId('calendar-day');

test('the month, a day, and what is on it', async ({ page }) => {
  await seed(page);
  await page.goto('plan?tab=calendar');
  await expect(page.getByTestId('calendar-heading')).toHaveText('Janvier 2027');
  // Today is chosen: the daily pill is on it.
  await expect(day(page)).toContainText("Aujourd'hui · mardi 12 janvier");
  // Its hour has passed: though daily, it is not folded away.
  await expect(day(page).getByTestId('calendar-event')).toContainText('En retard');

  await page.getByRole('button', { name: /^mercredi 20 janvier, 2 éléments/ }).tap();
  await expect(day(page).getByTestId('calendar-event')).toHaveCount(1);
  await expect(day(page).getByTestId('calendar-event')).toContainText(/^10:30.Ophtalmologue/);
  await expect(day(page)).toContainText('Dr Martin');
  await day(page).getByTestId('calendar-event').filter({ hasText: 'Ophtalmologue' }).tap();
  await expect(page).toHaveURL(/reminder\?id=eye/);
  await page.goBack();

  // A new appointment on a chosen day starts on that day.
  await page.getByRole('button', { name: /^vendredi 22 janvier/ }).tap();
  await day(page).getByRole('button', { name: 'Ajouter', exact: true }).tap();
  await day(page).getByRole('button', { name: 'Rendez-vous' }).tap();
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue('2027-01-22');
  await page.goBack();

  await button(page, 'Mois suivant').tap();
  await expect(page.getByTestId('calendar-heading')).toHaveText('Février 2027');
  await button(page, "Aujourd'hui").tap();
  await expect(page.getByTestId('calendar-heading')).toHaveText('Janvier 2027');
});

test('the week and the list leave the daily ones aside', async ({ page }) => {
  await seed(page);
  await page.goto('plan?tab=calendar');
  await button(page, 'Semaine').tap();
  await expect(page.getByTestId('calendar-heading')).toHaveText('11 – 17 janv.');
  await expect(day(page).filter({ hasText: 'Vendredi 15' })).toContainText('Ordonnance');
  await expect(day(page).filter({ hasText: 'Dimanche 17' })).toContainText('Sortie longue');
  await expect(day(page).filter({ hasText: 'Dimanche 17' })).toContainText('Semi-marathon');

  await button(page, 'À venir').tap();
  const days = day(page);
  // Today, for what is late, then the four days with something.
  await expect(days).toHaveCount(5);
  await expect(days.nth(0)).toContainText('En retard');
  await expect(days.nth(1)).toContainText('Ordonnance');
  await expect(days.nth(4)).toContainText("Date de l'objectif");
  await expect(page.getByTestId('calendar').getByText('Cette semaine')).toBeVisible();
  await days.nth(4).getByTestId('calendar-event').tap();
  await expect(page).toHaveURL(/goals\/run/);
});

test('an event dragged onto another day moves there; undo, and tap-to-place', async ({ page }) => {
  await seed(page);
  await page.goto('plan?tab=calendar');
  await page.getByRole('button', { name: /^mercredi 20 janvier/ }).tap();
  const eye = day(page).getByTestId('calendar-event').filter({ hasText: 'Ophtalmologue' });
  await eye.scrollIntoViewIfNeeded();
  const from = (await eye.boundingBox())!;
  const to = (await page.getByRole('button', { name: /^vendredi 22 janvier/ }).boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + from.height / 2 - 20, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText('« Ophtalmologue » déplacé au ven. 22 janv.')).toBeVisible();
  // The day it went to is shown, at the same hour.
  await expect(day(page)).toContainText('Vendredi 22 janvier');
  await expect(day(page).getByTestId('calendar-event').filter({ hasText: 'Ophtalmologue' })).toContainText(/^10:30/);
  await expect(page.getByText(/maintenez-le pour le déplacer/)).toHaveCount(0);

  await button(page, 'Annuler').tap();
  await page.getByRole('button', { name: /^mercredi 20 janvier/ }).tap();
  await expect(day(page)).toContainText('Ophtalmologue');

  // Picked up and let go where it was: then a tap on a day places it.
  await page.getByRole('button', { name: /^dimanche 17 janvier/ }).tap();
  const run = day(page).getByTestId('calendar-event').filter({ hasText: 'Sortie longue' });
  await run.scrollIntoViewIfNeeded();
  const box = (await run.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 3 });
  await page.mouse.up();
  await expect(page.getByTestId('calendar-moving')).toContainText('Touchez le jour où mettre « Sortie longue »');
  await page.getByRole('button', { name: /^lundi 18 janvier/ }).tap();
  await expect(page.getByTestId('calendar-moving')).toHaveCount(0);
  await expect(day(page)).toContainText('Lundi 18 janvier');
  await expect(day(page)).toContainText('Sortie longue');

  // Routines stay where they are: holding one does nothing.
  await day(page).getByRole('button', { name: 'Chaque jour · 1' }).tap();
  const pill = day(page).getByTestId('calendar-event').filter({ hasText: 'Comprimé' });
  await pill.scrollIntoViewIfNeeded();
  const p = (await pill.boundingBox())!;
  await page.mouse.move(p.x + 40, p.y + p.height / 2);
  await page.mouse.down();
  await page.mouse.move(p.x + 80, p.y + p.height / 2, { steps: 3 });
  await page.mouse.up();
  await expect(page.getByTestId('calendar-moving')).toHaveCount(0);
});

test('what comes back every day is folded on one line, and a day is added to from there', async ({ page }) => {
  await seed(page);
  await page.goto('plan?tab=calendar');
  await page.getByRole('button', { name: /^jeudi 14 janvier/ }).tap();
  await expect(day(page).getByTestId('calendar-event')).toHaveCount(0);
  const folded = day(page).getByRole('button', { name: 'Chaque jour · 1' });
  await folded.tap();
  await expect(day(page).getByTestId('calendar-event')).toContainText('Comprimé');
  await folded.tap();
  await expect(day(page).getByTestId('calendar-event')).toHaveCount(0);

  await day(page).getByRole('button', { name: 'Ajouter', exact: true }).tap();
  await day(page).getByRole('button', { name: 'Rappel', exact: true }).tap();
  await expect(page).toHaveURL(/reminder\?day=2027-01-14/);
});

test('the view is remembered after a reload', async ({ page }) => {
  await seed(page);
  await page.goto('plan?tab=calendar');
  await button(page, 'Semaine').tap();
  await expect(button(page, 'Semaine')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(button(page, 'Semaine')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('calendar-heading')).toHaveText('11 – 17 janv.');
  // Another week: a tap on the heading comes back.
  await button(page, 'Semaine suivante').tap();
  await expect(page.getByTestId('calendar-heading')).toHaveText('18 – 24 janv.');
  await button(page, "Aujourd'hui").tap();
  await expect(page.getByTestId('calendar-heading')).toHaveText('11 – 17 janv.');
});
