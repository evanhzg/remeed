import type { Page } from '@playwright/test';
import { button, expect, test, CONFIRM_MS } from './fixtures';

const appt = (at: string) => ({ id: 'r', kind: 'appointment', title: 'Diabétologue', practitioner: 'Dr Exemple', at, enabled: true });
const seed = (page: Page, at: string, visits: object[] | null = null) =>
  page.addInitScript(
    ([r, v]) => {
      if (localStorage.getItem('visits-seeded')) return;
      localStorage.setItem('visits-seeded', '1');
      localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: [r], dismissed: [] }, version: 1 }));
      if (v) localStorage.setItem('remeed-visits', JSON.stringify({ state: { visits: v }, version: 0 }));
    },
    [appt(at), visits] as const,
  );
const bubble = (page: Page) => page.getByTestId('bubble-visit');

test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-12T09:00:00Z') })); // 10:00 in Paris

test('the day before: questions to ask, kept, and never written on the appointment', async ({ page }) => {
  await seed(page, '2027-01-13T09:30:00Z');
  await page.goto('./');
  await expect(bubble(page)).toContainText('Diabétologue · Demain 10:30');
  await bubble(page).tap();
  await expect(page).toHaveURL(/visit\?id=r$/);
  await page.getByLabel('Ajouter une question').fill('Ma question à moi');
  await button(page, 'Ajouter').tap();
  await button(page, 'Renouveler mon ordonnance').tap();
  await page.getByRole('checkbox', { name: 'Posée : Ma question à moi' }).tap();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Posée : Ma question à moi' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Posée : Renouveler mon ordonnance' })).not.toBeChecked();
  // The circle may read reminders: the questions are not there.
  expect(await page.evaluate(() => localStorage.getItem('remeed-reminders'))).not.toContain('question');
  await page.goto('./');
  await expect(page.getByRole('link', { name: 'Diabétologue · Demain 10:30. 2 questions prêtes' })).toBeVisible();
});

test('afterwards: a note, then Today stops asking; the visit stays in the list', async ({ page }) => {
  await seed(page, '2027-01-11T09:30:00Z');
  await page.goto('./');
  await expect(bubble(page)).toContainText('quelque chose à retenir ?');
  await bubble(page).tap();
  await page.getByLabel('Après la visite').fill('Revenir dans trois mois');
  await page.goto('./');
  await expect(page.getByText("Aujourd'hui").first()).toBeVisible();
  await expect(bubble(page)).toHaveCount(0);
  await page.goto('visits');
  await page.getByTestId('visit-row').filter({ hasText: 'Revenir dans trois mois' }).tap();
  await expect(page.getByLabel('Après la visite')).toHaveValue('Revenir dans trois mois');
  await button(page, 'Supprimer ces notes').tap();
  await page.waitForTimeout(CONFIRM_MS);
  await button(page, 'Supprimer ces notes ?').tap();
  await expect(page.getByText('Rien de noté pour le moment')).toBeVisible();
});

test('nothing to note is an answer too', async ({ page }) => {
  await seed(page, '2027-01-11T09:30:00Z');
  await page.goto('./');
  await bubble(page).tap();
  await button(page, 'Rien à noter').tap();
  await expect(page).not.toHaveURL(/visit/);
  await expect(bubble(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Aujourd'hui").first()).toBeVisible();
  await expect(bubble(page)).toHaveCount(0);
});

test('the next visit takes up what was not asked, and shows the last one', async ({ page }) => {
  await seed(page, '2027-01-13T09:30:00Z', [{ id: 'old', reminderId: 'r', title: 'Diabétologue', at: '2026-10-12T08:00:00.000Z', ask: [{ id: 'a', text: 'Déjà posée', done: true }, { id: 'b', text: 'Pas encore posée' }], after: 'Tout va bien' }]);
  await page.goto('plan');
  await page.goto('reminder?id=r');
  await button(page, 'Préparer la visite').tap();
  await expect(page.getByTestId('visit-changed')).toContainText('Depuis la visite du');
  await expect(page.getByTestId('visit-past')).toContainText('Tout va bien');
  await button(page, 'Reprendre la question restée en attente').tap();
  await expect(page.getByTestId('visit-ask').getByRole('checkbox')).toHaveCount(1);
  await expect(page.getByTestId('visit-ask')).toContainText('Pas encore posée');
});
