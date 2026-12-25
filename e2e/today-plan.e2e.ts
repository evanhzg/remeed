// Today and Plan: each test replays what a tester did (the review's R-ids).

import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

// Tuesday 12 January 2027, 10:00 in Paris.
test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-12T09:00:00Z') }));

const row = (page: Page, name: string) => page.getByTestId('reminder-row').filter({ hasText: name });

const addMedicine = async (page: Page, name: string, time: string) => {
  await page.goto('add');
  await button(page, /Médicament/).tap();
  await field(page, 'Nom').fill(name);
  await field(page, 'Heure').fill(time);
};

test('R014: the intake times of a new medicine are reminded', async ({ page }) => {
  await addMedicine(page, 'Metformine', '20:00');
  await expect(page.getByRole('switch', { name: 'Me rappeler à ces heures' })).toBeChecked();
  await button(page, 'Enregistrer').tap();
  await expect(page).toHaveURL(/item\//);
  await page.goto('./');
  await expect(row(page, 'Metformine')).toContainText('20:00');
});

test('R014: switched off, nothing is reminded', async ({ page }) => {
  await addMedicine(page, 'Metformine', '20:00');
  await page.getByRole('switch', { name: 'Me rappeler à ces heures' }).click();
  await button(page, 'Enregistrer').tap();
  await expect(page).toHaveURL(/item\//);
  await page.goto('plan');
  await expect(row(page, 'Metformine')).toHaveCount(0);
});

const once = async (page: Page, title: string, day: string, time: string) => {
  await page.goto('reminder');
  await field(page, 'Titre').fill(title);
  await page.getByLabel('Jour', { exact: true }).fill(day);
  await page.getByLabel('Heure', { exact: true }).fill(time);
};

test('R020, R093: late is said in words, and only once the time has passed', async ({ page }) => {
  await once(page, 'Levothyrox', '2027-01-12', '23:30');
  await button(page, 'Enregistrer').tap();
  await once(page, 'Metformine', '2027-01-12', '08:00');
  await button(page, 'Garder cette date').tap();
  await button(page, 'Enregistrer').tap();
  await page.goto('plan');
  await button(page, 'Activer · Insuline lente').tap();
  await page.goto('./');
  await expect(row(page, 'Metformine')).toContainText('En retard');
  await expect(row(page, 'Levothyrox')).not.toContainText('En retard');
  await expect(row(page, 'Insuline lente')).toContainText('21:00');
  await expect(row(page, 'Insuline lente')).not.toContainText('pas encore prise');
});

test("a time already gone today asks, and can be moved to tomorrow", async ({ page }) => {
  await page.clock.setSystemTime(new Date('2027-01-12T20:30:00Z')); // 21:30
  await once(page, 'Appeler Marc', '2027-01-12', '20:30');
  await expect(page.getByTestId('past-date')).toContainText('20:30 est déjà passé');
  // A kept one still rings by push: nothing says otherwise.
  await expect(page.getByTestId('past-date')).not.toContainText('sonnerait');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await button(page, 'Demain 20:30').tap();
  await expect(page.getByTestId('past-date')).toHaveCount(0);
  await button(page, 'Enregistrer').tap();
  await page.goto('plan');
  await expect(row(page, 'Appeler Marc')).toContainText('Demain 20:30');
});

test('R067: a date years ago is questioned, and listed with its year', async ({ page }) => {
  await once(page, 'Vieux rappel', '2020-01-01', '08:00');
  await expect(page.getByTestId('past-date')).toContainText('2020');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await page.getByLabel('Jour', { exact: true }).fill('9999-12-31');
  await expect(page.getByText("Vérifiez l’année de cette date.")).toBeVisible();
  await page.getByLabel('Jour', { exact: true }).fill('2020-01-01');
  await button(page, 'Garder cette date').tap();
  await button(page, 'Enregistrer').tap();
  await page.goto('plan');
  await expect(row(page, 'Vieux rappel')).toContainText('2020');
});

const appointment = async (page: Page, title: string, date: string, time: string, other = false) => {
  await page.goto('reminder?kind=appointment');
  await page.getByRole('textbox').first().fill(title);
  if (other) await button(page, 'Autre (perso, travail)').tap();
  await page.getByLabel('Date', { exact: true }).fill(date);
  await page.getByLabel('Heure', { exact: true }).fill(time);
  await button(page, 'Enregistrer').tap();
};

test('R015: the coming list says the month, and the year of another one', async ({ page }) => {
  await appointment(page, 'Vétérinaire', '2027-03-09', '10:00');
  await appointment(page, 'Dentiste', '2028-01-15', '10:00');
  await page.goto('plan?tab=calendar');
  await button(page, 'À venir').tap();
  await page.goto('plan');
  await expect(row(page, 'Vétérinaire')).toContainText('9 mars');
  await expect(row(page, 'Dentiste')).toContainText('2028');
});

test('R015: the calendar list heads each day with its month', async ({ page }) => {
  await appointment(page, 'Vétérinaire', '2027-03-09', '10:00');
  await page.goto('plan?tab=calendar');
  await button(page, 'À venir').tap();
  await expect(page.getByText('Mardi 9 mars', { exact: true })).toBeVisible();
});

test('R061, R065: Today tells of a coming appointment; a work meeting has no visit bubble', async ({ page }) => {
  await appointment(page, 'Neurologue', '2027-01-17', '10:00');
  await appointment(page, 'Point équipe', '2027-01-12', '18:00', true);
  await page.goto('./');
  await expect(page.getByTestId('today-coming')).toContainText('Neurologue');
  await expect(row(page, 'Point équipe')).toBeVisible();
  await expect(page.getByTestId('bubble-visit')).toHaveCount(0);
});

test('R069: several times a day in one go, and chosen days of the week', async ({ page }) => {
  await page.goto('reminder');
  await field(page, 'Titre').fill('Eau');
  await button(page, 'Répéter').tap();
  for (const time of ['12:00', '16:00']) {
    await field(page, 'Heure').fill(time);
    await button(page, 'Ajouter une autre heure').tap();
  }
  await field(page, 'Heure').fill('20:00');
  await button(page, 'Jours choisis').tap();
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  for (const d of ['lun.', 'mer.', 'ven.']) await button(page, d).tap();
  await button(page, 'Enregistrer').tap();
  await page.goto('plan');
  await expect(row(page, 'Eau')).toHaveCount(3);
  await expect(row(page, 'Eau').first()).toContainText('lun., mer., ven. à 12:00');
});

test('R069: every month, and every year, keep their words', async ({ page }) => {
  await page.goto('reminder');
  await field(page, 'Titre').fill('Pipette');
  await button(page, 'Répéter').tap();
  await button(page, 'Mois').tap();
  await field(page, 'Tous les (mois)').fill('1');
  await button(page, 'Enregistrer').tap();
  await page.goto('plan');
  await expect(row(page, 'Pipette')).toContainText('tous les mois');
});

test('R074: an appointment suggestion asks only for its date and is not offered twice', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Activer · Médecin traitant').tap();
  const sheet = page.getByTestId('appt-date-sheet');
  await expect(sheet.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await sheet.getByLabel('Prochain rendez-vous', { exact: true }).fill('2027-02-03');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(row(page, 'Médecin traitant')).toContainText('3 févr.');
  await expect(row(page, 'Médecin traitant')).toContainText('tous les ans');
  await expect(page.getByText('Indiquez la dernière date')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Activer · Médecin traitant' })).toHaveCount(0);
});

test('R074: from the last visit, the next one is a year later; a date to come is refused', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Activer · Médecin traitant').tap();
  const sheet = page.getByTestId('appt-date-sheet');
  await sheet.getByRole('button', { name: 'Dernier rendez-vous' }).click();
  await sheet.getByLabel('Dernier rendez-vous', { exact: true }).fill('2027-02-03');
  await expect(sheet).toContainText('ne peut pas être une date à venir');
  await expect(sheet.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await sheet.getByLabel('Dernier rendez-vous', { exact: true }).fill('2026-03-10');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(row(page, 'Médecin traitant')).toContainText('10 mars');
});

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-reminders')!).state.reminders);

for (const [unit, saved, words] of [
  ['Semaines', { everyDays: 7 }, 'tous les 7 j à 08:00'],
  ['Mois', { everyMonths: 1 }, 'tous les mois à 08:00'],
  ['Ans', { everyMonths: 12 }, 'tous les ans à 08:00'],
] as const) {
  test(`F-1: ${unit} with the number left empty means one, not every day`, async ({ page }) => {
    await page.goto('reminder');
    await field(page, 'Titre').fill('Pipette');
    await button(page, 'Répéter').tap();
    await field(page, 'Heure').fill('08:00');
    await button(page, unit).tap();
    await button(page, 'Enregistrer').tap();
    await page.goto('plan');
    await expect(row(page, 'Pipette')).toContainText(words);
    expect((await stored(page))[0]).toMatchObject(saved);
  });
}

test('F-5: on chosen days without a time, it is first due on one of them', async ({ page }) => {
  await page.goto('reminder');
  await field(page, 'Titre').fill('Poubelles');
  await button(page, 'Répéter').tap();
  await button(page, 'Jours choisis').tap();
  await button(page, 'lun.').tap();
  await button(page, 'Enregistrer').tap();
  await page.goto('plan');
  await expect(row(page, 'Poubelles')).toContainText('18 janv.');
  expect((await stored(page))[0].nextDue).toBe('2027-01-18');
});

test('F-11: on chosen days, a date picked on purpose stays, also through a rename', async ({ page }) => {
  await page.goto('reminder');
  await field(page, 'Titre').fill('Poubelles');
  await button(page, 'Répéter').tap();
  await button(page, 'Jours choisis').tap();
  await button(page, 'lun.').tap();
  // A Wednesday.
  await page.getByLabel('Prochaine date').fill('2027-01-20');
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await stored(page))[0]?.nextDue).toBe('2027-01-20');
  await page.goto(`reminder?id=${(await stored(page))[0].id}`);
  await field(page, 'Titre').fill('Poubelles jaunes');
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await stored(page))[0]).toMatchObject({ title: 'Poubelles jaunes', nextDue: '2027-01-20' });
  // Other days chosen, the date left alone: it moves to the first of them.
  await page.goto(`reminder?id=${(await stored(page))[0].id}`);
  await button(page, 'jeu.').tap();
  await button(page, 'lun.').tap();
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await stored(page))[0].nextDue).toBe('2027-01-21');
});

test('F-12: on a Friday, one postpone chip is lit for tomorrow', async ({ page }) => {
  await page.clock.setSystemTime(new Date('2027-01-15T09:00:00Z'));
  await goalWithUndatedStep(page);
  await page.goto('goals/g');
  await button(page, /Voyage/).first().tap();
  await button(page, 'Demain').tap();
  await expect(button(page, 'Demain')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Ce week-end')).not.toHaveAttribute('aria-pressed', 'true');
});

test('F-7: the suggestion sheet refuses a time already gone today', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Activer · Médecin traitant').tap();
  const sheet = page.getByTestId('appt-date-sheet');
  await sheet.getByLabel('Prochain rendez-vous', { exact: true }).fill('2027-01-12');
  await sheet.getByLabel('Heure (facultatif)', { exact: true }).fill('08:00');
  await expect(sheet).toContainText("08:00 est déjà passé aujourd’hui.");
  await expect(sheet.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await sheet.getByLabel('Heure (facultatif)', { exact: true }).fill('17:00');
  await expect(sheet.getByRole('button', { name: 'Enregistrer' })).toBeEnabled();
});

test('F-9: the appointment form agrees "semaines" in French', async ({ page }) => {
  await page.goto('reminder?kind=appointment');
  await expect(field(page, 'Répéter toutes les N semaines')).toBeVisible();
});

const goalWithUndatedStep = async (page: Page) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-goals')) return;
    const at = '2027-01-01T00:00:00.000Z';
    localStorage.setItem(
      'remeed-goals',
      JSON.stringify({ state: { goals: [{ id: 'g', title: 'Voyage', accent: 'blue', order: 0, createdAt: at, updatedAt: at }], steps: [{ id: 'a', goalId: 'g', title: 'Billets', kind: 'check', order: 0, createdAt: at, updatedAt: at }] }, version: 1 }),
    );
  });
};
const goals = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-goals')!).state);

test('F-10: a step without a date is put off in two taps', async ({ page }) => {
  await goalWithUndatedStep(page);
  await page.goto('goals/g');
  await button(page, /Billets/).first().tap();
  await button(page, 'Reporter').tap();
  await page.getByTestId('postpone-sheet').getByRole('button', { name: /^Demain/ }).click();
  await expect.poll(async () => (await goals(page)).steps[0].due).toBe('2027-01-13');
});

test('F-3, F-10: putting a goal off keeps the other edits, and Save writes both', async ({ page }) => {
  await goalWithUndatedStep(page);
  await page.goto('goals/g');
  await button(page, /Voyage/).first().tap();
  await field(page, 'Titre').fill('Voyage en Italie');
  await button(page, 'Demain').tap();
  await expect(field(page, 'Titre')).toHaveValue('Voyage en Italie');
  expect((await goals(page)).goals[0].target).toBeUndefined();
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await goals(page)).goals[0]).toMatchObject({ title: 'Voyage en Italie', target: '2027-01-13' });
});

const goalWithSteps = async (page: Page) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-goals')) return;
    const at = '2027-01-01T00:00:00.000Z';
    const step = (id: string, title: string, order: number) => ({ id, goalId: 'g', title, kind: 'check', due: '2027-01-12', order, createdAt: at, updatedAt: at });
    localStorage.setItem(
      'remeed-goals',
      JSON.stringify({ state: { goals: [{ id: 'g', title: 'Voyage', accent: 'blue', order: 0, createdAt: at, updatedAt: at }], steps: [step('a', 'Billets', 0), step('b', 'Hôtel', 1), step('c', 'Valise', 2), step('d', 'Passeport', 3)] }, version: 1 }),
    );
  });
};

test('R055: a step is ticked or put off from Today, and the others are counted', async ({ page }) => {
  await goalWithSteps(page);
  await page.goto('./');
  const block = page.getByTestId('today-steps');
  await expect(block).toContainText('+1 autre');
  await block.getByRole('checkbox', { name: 'Billets' }).click();
  await expect(block).not.toContainText('Billets');
  await button(page, 'Reporter « Hôtel »').tap();
  await page.getByTestId('postpone-sheet').getByRole('button', { name: /^Demain/ }).click();
  await expect(block).not.toContainText('Hôtel');
  await expect(block).toContainText('Passeport');
});

test('R103: Today shows three low items and the rest on demand', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-v1')) return;
    const now = Date.parse('2027-01-12T09:00:00Z');
    const items = Array.from({ length: 9 }, (_, i) => ({ id: `i${i}`, name: `Article ${i}`, icon: 'cube-outline', type: 'other', unit: 'boîtes', qty: 0, minQty: 1, leadDays: 3, createdAt: now }));
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
  });
  await page.goto('./');
  const all = button(page, /Voir les 6 autres|6 autres/);
  await expect(all).toBeVisible();
  await expect(page.getByText('Article 5', { exact: true })).toHaveCount(0);
  await all.tap();
  await expect(page.getByText('Article 5', { exact: true })).toBeVisible();
});

test('R108: with many items, the reminder form searches them', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-v1')) return;
    const items = Array.from({ length: 40 }, (_, i) => ({ id: `i${i}`, name: `Article ${i}`, icon: 'cube-outline', type: 'other', unit: 'boîtes', qty: 5, minQty: 1, leadDays: 3 }));
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
  });
  await page.goto('reminder');
  await expect(page.getByTestId('stock-picker').getByRole('button')).toHaveCount(1);
  await button(page, 'Lier un article').tap();
  await page.getByRole('searchbox', { name: 'Chercher un article' }).fill('article 37');
  await page.getByTestId('stock-picker').getByRole('button', { name: 'Article 37' }).tap();
  await expect(page.getByTestId('stock-picker').getByRole('button')).toHaveCount(2);
});

