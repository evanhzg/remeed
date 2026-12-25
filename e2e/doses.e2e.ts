// Doses that do not vanish: each tester's steps, replayed.
import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

const row = (page: Page, name: string) => page.getByTestId('reminder-row').filter({ hasText: name });
/** Before the app first loads: what an earlier day left. */
const seed = (page: Page, key: string, state: unknown, version = 1) =>
  page.addInitScript(([k, v]) => void (localStorage.getItem(k) ?? localStorage.setItem(k, v)), [key, JSON.stringify({ state, version })] as const);
const reminders = (page: Page, list: object[]) => seed(page, 'remeed-reminders', { reminders: list, dismissed: [] });
type Saved = { title: string; time?: string; uses?: number; lastDone?: string; nextDue?: string; enabled: boolean };
const saved = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('remeed-reminders')!) as { state: { reminders: Saved[] } }).state.reminders);
const daily = { kind: 'custom', everyDays: 1, enabled: true, since: '2026-12-01T09:00:00.000Z' };
const clockAt = (page: Page, when: string) => page.clock.install({ time: new Date(when) });

test('later than four hours, "Plus tard" still offers done, later or not this time', async ({ page }) => {
  await clockAt(page, '2027-01-12T13:00:00Z'); // 14:00 in Paris
  await reminders(page, [{ ...daily, id: 'a', title: 'Antibiotique', time: '09:00' }]);
  await page.goto('plan');
  await row(page, 'Antibiotique').getByRole('button', { name: 'Plus tard' }).tap();
  await expect(page.getByTestId('due')).toContainText('Prévu à 09:00');
  await expect(page.getByText('Déjà fait')).toHaveCount(0);
  await button(page, '30 min').tap();
  await expect(row(page, 'Antibiotique')).toContainText('Rappel 14:30');
});

test('"Fait" tapped by mistake is taken back, from the message or from the done list', async ({ page }) => {
  await clockAt(page, '2027-01-12T09:00:00Z');
  await reminders(page, [{ ...daily, id: 'a', title: 'Vitamines', time: '09:00' }]);
  await page.goto('plan');
  await row(page, 'Vitamines').getByRole('button', { name: 'Fait', exact: true }).tap();
  await expect(page.getByTestId('undo-toast')).toContainText('Vitamines : fait');
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  await expect(row(page, 'Vitamines')).toContainText('09:00');

  await row(page, 'Vitamines').getByRole('button', { name: 'Fait', exact: true }).tap();
  await page.getByTestId('done-today').getByText("Fait aujourd’hui").tap();
  await page.getByTestId('done-today').getByRole('button', { name: 'Pas encore pris' }).tap();
  await expect(row(page, 'Vitamines')).toContainText('09:00');
});

test('a one-off ticked is filed as done, with a way back', async ({ page }) => {
  await clockAt(page, '2027-01-12T09:00:00Z');
  await reminders(page, [{ id: 'a', kind: 'custom', title: 'Pipette Mina', nextDue: '2027-01-12', enabled: true }]);
  await page.goto('plan');
  await row(page, 'Pipette Mina').getByRole('button', { name: 'Fait', exact: true }).tap();
  await expect(page.getByText(/Faits/)).toBeVisible();
  await expect(row(page, 'Pipette Mina')).toContainText('Fait le 12 janv.');
  await expect(page.getByText(/Désactivés/)).toHaveCount(0);
  await row(page, 'Pipette Mina').getByRole('button', { name: 'Pas encore pris' }).tap();
  await expect(row(page, 'Pipette Mina').getByRole('button', { name: 'Fait', exact: true })).toBeVisible();
});

test('after midnight last night’s dose is still late, and ticking it leaves tonight’s', async ({ page }) => {
  await clockAt(page, '2027-01-12T23:10:00Z'); // 00:10 on the 13th in Paris
  await reminders(page, [{ ...daily, id: 'a', title: 'Traitement du soir', time: '23:00', lastDone: '2027-01-11T22:05:00.000Z' }]);
  await page.goto('.');
  await expect(row(page, 'Traitement du soir').filter({ hasText: 'Non coché · hier 23:00' })).toBeVisible();
  await page.goto('plan');
  await button(page, 'Fait en retard · Traitement du soir').tap();
  await expect(page.getByText('Non coché')).toHaveCount(0);
  // Tonight's is still to do.
  await expect(row(page, 'Traitement du soir').getByRole('button', { name: 'Fait', exact: true })).toBeVisible();
  await expect(page.getByTestId('done-today')).toHaveCount(0);
});

test('a missed 14-day injection is still late the next morning, and can be set aside', async ({ page }) => {
  await clockAt(page, '2026-12-30T08:00:00Z');
  await reminders(page, [{ ...daily, id: 'a', title: 'Injection', time: '20:00', everyDays: 14, nextDue: '2026-12-29' }]);
  await page.goto('.');
  await expect(row(page, 'Injection')).toContainText('Non coché · hier 20:00');
  await button(page, 'Pas fait · Injection').tap();
  await expect(page.getByText('Non coché')).toHaveCount(0);
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  await expect(row(page, 'Injection')).toContainText('Non coché');
});

test('a late basal dose counts for last night, not tonight', async ({ page }) => {
  await clockAt(page, '2027-01-12T08:00:00Z');
  await reminders(page, [{ ...daily, id: 'b', kind: 'basal', title: 'Insuline lente', time: '22:00' }]);
  await page.goto('plan');
  await button(page, /^Pris en retard/).tap();
  await expect(page).toHaveURL(/for=2027-01-11/);
  await page.getByRole('textbox', { name: /Insuline/ }).fill('20');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByText('Non coché')).toHaveCount(0);
  await expect(page.getByTestId('done-today')).toHaveCount(0);
});

test('the last visit date gives the next check-up a year later, and a future "done on" is refused', async ({ page }) => {
  await clockAt(page, '2026-12-24T09:00:00Z');
  // A check-up made without a date, as the suggestion used to leave it.
  await reminders(page, [{ id: 'gp', kind: 'appointment', title: 'Médecin traitant', everyDays: 365, preset: 'gp', enabled: true }]);
  await page.goto('reminder?id=gp');
  await page.getByLabel('Date de votre dernière visite').fill('2026-12-31');
  await expect(page.getByText('ne peut pas être une date à venir')).toBeVisible();
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await page.getByLabel('Date de votre dernière visite').fill('2026-03-10');
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await saved(page))[0]?.nextDue).toBe('2027-03-10');
  await expect(page.getByText(/de retard/)).toHaveCount(0);
});

test('a "Fait le" date to come is refused on a repeating reminder too', async ({ page }) => {
  await clockAt(page, '2026-12-24T09:00:00Z');
  await reminders(page, [{ id: 'a', kind: 'custom', title: 'Pipette Mina', everyDays: 30, nextDue: '2027-01-12', enabled: true }]);
  await page.goto('reminder?id=a');
  await page.getByLabel('Fait le').fill('2026-12-31');
  await expect(page.getByText('ne peut pas être une date à venir')).toBeVisible();
  await expect(button(page, 'Enregistrer')).toBeDisabled();
});

test('a changed dose and time change the reminders, not add to them', async ({ page }) => {
  await clockAt(page, '2027-01-12T09:00:00Z');
  const med = { id: 'm', name: 'Lamotrigine', icon: 'medkit-outline', type: 'medication', unit: 'comprimé', qty: 60, minQty: 0, leadDays: 7, createdAt: Date.parse('2027-01-01T09:00:00Z'), details: { dose: 1, doseUnit: 'comprimé', times: ['08:00', '20:00'] } };
  await seed(page, 'remeed-v1', { items: [med], moves: [], packs: [] }, 2);
  await reminders(
    page,
    ['08:00', '20:00'].map((time) => ({ ...daily, id: time, title: 'Lamotrigine · 1 comprimé', time, preset: `med:m:${time}`, itemId: 'm', uses: 1 })),
  );
  await page.goto('item/m');
  await button(page, 'Détails').or(page.getByRole('tab', { name: 'Détails' })).first().tap();
  await field(page, /^Dose/).first().fill('2');
  // 08:00 goes, 09:00 comes.
  await button(page, '08:00 ✕').tap();
  await page.getByPlaceholder('HH:MM').fill('09:00');
  await button(page, 'Ajouter').tap();
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('undo-toast')).toContainText('Rappels mis à jour : 09:00, 20:00');
  expect((await saved(page)).map((r) => [r.time, r.title, r.uses]).sort()).toEqual([
    ['09:00', 'Lamotrigine · 2 comprimés', 2],
    ['20:00', 'Lamotrigine · 2 comprimés', 2],
  ]);
});

test('ticked in Paris, the next evening’s dose is still asked in Tokyo, with a notice', async ({ browser, baseURL }) => {
  const open = async (timezoneId: string, when: string, stored?: string) => {
    const context = await browser.newContext({ baseURL, timezoneId, locale: 'fr-FR', serviceWorkers: 'block' });
    await context.route(/supabase\.(co|in)/, (route) => route.abort());
    await context.addInitScript((list) => {
      localStorage.setItem('remeed-test-signed-in', '1');
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2, stockList: false, stockSort: 'urgency' }, version: 0 }));
      if (!localStorage.getItem('remeed-reminders')) localStorage.setItem('remeed-reminders', list);
    }, stored ?? JSON.stringify({ state: { reminders: [{ ...daily, id: 'a', title: 'Traitement', time: '22:00' }], dismissed: [] }, version: 1 }));
    const page = await context.newPage();
    await page.clock.install({ time: new Date(when) });
    await page.goto('plan');
    return { context, page };
  };
  const paris = await open('Europe/Paris', '2026-12-24T21:05:00Z');
  await row(paris.page, 'Traitement').getByRole('button', { name: 'Fait', exact: true }).tap();
  await expect(paris.page.getByTestId('done-today')).toBeVisible();
  const stored = await paris.page.evaluate(() => localStorage.getItem('remeed-reminders')!);
  await paris.context.close();

  const tokyo = await open('Asia/Tokyo', '2026-12-24T23:30:00Z', stored); // 08:30 on the 25th
  await expect(row(tokyo.page, 'Traitement').getByTestId('zone-changed')).toContainText('Fuseau horaire changé');
  await expect(tokyo.page.getByTestId('done-today')).toHaveCount(0);
  await tokyo.context.close();
});
