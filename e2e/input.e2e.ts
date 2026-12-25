// What is typed is kept or refused with a reason: the testers' steps, replayed.
import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

const card = (page: Page, name: string) => page.getByTestId('item-card').filter({ hasText: name });
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-v1') ?? '{}').state.items as Record<string, any>[]);

async function open(page: Page, type: RegExp, name: string) {
  await page.goto('add');
  await page.getByRole('button', { name: type }).tap();
  await field(page, 'Nom').fill(name);
}

async function saveNew(page: Page) {
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Retour')).toBeVisible();
}

test('an EpiPen is not scheduled: no time is assumed, and as needed means no run-out (R001)', async ({ page }) => {
  await open(page, /Médicament/, 'EpiPen');
  await field(page, /^Quantité/).fill('2');
  await expect(button(page, '08:00  ✕')).toHaveCount(0);
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await button(page, 'Seulement au besoin').tap();
  await saveNew(page);

  const [item] = await stored(page);
  expect(item.details.times).toEqual([]);
  expect(item.usagePerDay).toBeUndefined();
  await page.goto('stock');
  await expect(card(page, 'EpiPen')).not.toContainText('jour');
  await expect(card(page, 'EpiPen')).not.toContainText('Stock bas');
});

test('a dose time typed as "8pm" is saved as 20:00, even if not added first (R003)', async ({ page }) => {
  await open(page, /Médicament/, 'Lantus cp');
  await field(page, 'Heure').fill('08:00');
  await button(page, 'Ajouter').tap();
  await field(page, 'Heure').fill('8pm');
  await field(page, /^Quantité/).fill('30');
  await saveNew(page);
  expect((await stored(page))[0].details.times).toEqual(['08:00', '20:00']);
});

test('an evening reminder typed "8:30 PM" rings at 20:30, and 25:99 is refused (R003)', async ({ page }) => {
  // At noon: past 20:30 the next ring is tomorrow's.
  await page.clock.setFixedTime(new Date().setHours(12, 0, 0, 0));
  await page.goto('reminder');
  await field(page, 'Titre').fill('Insuline du soir');
  const time = field(page, 'Heure');
  await time.pressSequentially('25:99');
  await expect(time).toHaveValue('25:99');
  await expect(page.getByRole('alert')).toContainText('Heure non comprise');
  await expect(button(page, 'Enregistrer')).toBeDisabled();

  await time.fill('');
  await time.pressSequentially('8:30 PM');
  await expect(page.getByText('Compris : 20:30')).toBeVisible();
  await button(page, 'Enregistrer').tap();
  // The day in front of it depends on when this runs.
  await expect(button(page, /Insuline du soir.*20:30/).first()).toBeVisible();
});

test('a dose in mg keeps a stock in tablets (R005)', async ({ page }) => {
  await open(page, /Médicament/, 'Doliprane');
  await field(page, 'Dose par prise').fill('500');
  await button(page, 'mg').tap();
  await expect(field(page, 'Unité du stock').or(field(page, 'Unité')).last()).toHaveValue('comprimés');
  await field(page, /^Dosage par unité/).fill('500');
  await field(page, 'Heure').fill('08:00');
  await button(page, 'Ajouter').tap();
  await field(page, 'Heure').fill('20:00');
  await field(page, 'Quantité (comprimés)').fill('120');
  await saveNew(page);
  await page.goto('stock');
  await expect(card(page, 'Doliprane')).toContainText('60 jours');
});

test('the add form keeps 2,5 and refuses -5, abc and huge numbers (R023)', async ({ page }) => {
  await open(page, /Autre Tout le reste/, 'Compresses');
  const qty = field(page, /^Quantité/);
  for (const bad of ['-5', 'abc', '999999999999999999999']) {
    await qty.fill(bad);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(button(page, 'Enregistrer')).toBeDisabled();
  }
  await qty.fill('2,5');
  await saveNew(page);
  expect((await stored(page))[0].qty).toBe(2.5);
});

test('"every 3.5 days" is refused with a way out, not scheduled every 4 (R025)', async ({ page }) => {
  await open(page, /Médicament/, 'Estradot');
  await field(page, 'Heure').fill('08:00');
  await field(page, /^Quantité/).fill('8');
  await saveNew(page);
  await button(page, 'Détails').tap();
  await field(page, 'Tous les (jours)').fill('3.5');
  await expect(page.getByRole('alert')).toContainText('Jours entiers seulement');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  expect((await stored(page))[0].details.everyDays).toBeUndefined();
});

test('insulin is used in units a day, and pens in stock are never "out" (R027)', async ({ page }) => {
  await open(page, /Insuline Stylo/, 'NovoRapid');
  await field(page, /^Quantité/).fill('5');
  await field(page, 'Unités par jour (U)').fill('30');
  await saveNew(page);
  await page.goto('stock');
  await expect(card(page, 'NovoRapid')).toContainText('50 jours');

  await card(page, 'NovoRapid').getByRole('link').tap();
  await button(page, 'Détails').tap();
  await expect(field(page, 'Unités par jour (U)')).toHaveValue('30');
  await field(page, 'Unités par jour (U)').fill('1000');
  await button(page, 'Enregistrer').tap();
  await field(page, 'Unités par jour (U)').fill('900');
  await field(page, 'Unités par contenant').fill('100');
  await button(page, 'Enregistrer').tap();
  await page.goto('stock');
  // 9 pens a day from 5: less than a day, not "out".
  await expect(card(page, 'NovoRapid')).toContainText('moins d’1 jour');
  await expect(card(page, 'NovoRapid')).not.toContainText('épuisé');
});

test('fixing a stock saved in mg drops the 1000 a day it was given (R005, B4-04)', async ({ page }) => {
  // What the earlier version saved: tablets counted as mg.
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-v1')) return;
    const item = { id: 'mg', type: 'medication', name: 'Doliprane', icon: 'medical', unit: 'mg', qty: 120, minQty: 7, usagePerDay: 1000, leadDays: 7, createdAt: Date.now(), details: { dose: 500, doseUnit: 'mg', times: ['08:00', '20:00'] } };
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [item], moves: [] }, version: 2 }));
  });
  await page.goto('item/mg');
  await button(page, 'Détails').tap();
  await field(page, 'Unité').fill('comprimés');
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  expect((await stored(page))[0].usagePerDay).toBeUndefined();
  await field(page, /^Dosage par unité/).fill('500');
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await stored(page))[0].usagePerDay).toBe(2);
});

/** The message a refused field points to. */
async function reason(page: Page, input: ReturnType<typeof field>) {
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  const id = await input.getAttribute('aria-describedby');
  return page.locator(`[id="${id}"]`);
}

test('a refused field carries its reason, for a screen reader coming back to it', async ({ page }) => {
  await open(page, /Autre Tout le reste/, 'Compresses');
  const qty = field(page, /^Quantité/);
  await qty.fill('abc');
  await expect(await reason(page, qty)).toContainText('Entrez un nombre');
  await qty.fill('2');
  await expect(qty).not.toHaveAttribute('aria-invalid', 'true');

  await page.goto('reminder');
  const time = field(page, 'Heure');
  await time.fill('25:99');
  await expect(await reason(page, time)).toContainText('Heure non comprise');
});

const seed = (page: Page, item: Record<string, unknown>) =>
  page.addInitScript((it) => {
    if (!localStorage.getItem('remeed-v1')) localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [{ qty: 5, minQty: 1, leadDays: 7, createdAt: Date.now(), ...it }], moves: [] }, version: 2 }));
  }, item);

test('giving an insulin its size keeps the use it had', async ({ page }) => {
  await seed(page, { id: 'pen', type: 'insulin', name: 'Stylo', icon: 'eyedrop', unit: 'stylos', usagePerDay: 0.5, details: {} });
  await page.goto('item/pen');
  await button(page, 'Détails').tap();
  await field(page, 'Unités par contenant').fill('300');
  await expect(field(page, 'Unités par jour (U)')).toHaveValue('150');
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  expect((await stored(page))[0].usagePerDay).toBe(0.5);
});

test('a date that cannot be read holds Save back instead of being dropped', async ({ page }) => {
  await open(page, /Médicament/, 'EpiPen');
  await button(page, 'Seulement au besoin').tap();
  const expiry = page.getByLabel('Date de péremption', { exact: true });
  // As typed on a phone, where this is a plain text field.
  await expiry.evaluate((e: HTMLInputElement) => (e.type = 'text'));
  await expiry.fill('31/12/2027');
  await expect(page.getByRole('alert')).toContainText('Date non comprise');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
});

test('a stored date that cannot be read is shown, and blocks Save until corrected', async ({ page }) => {
  await seed(page, { id: 'med', type: 'medication', name: 'Cortisone', icon: 'medical', unit: 'comprimés', details: { dose: 1, doseUnit: 'comprimé', times: ['08:00'], rxEnd: '31/12/2027' } });
  await page.goto('item/med');
  await button(page, 'Détails').tap();
  await expect(page.getByRole('alert')).toContainText('Date non comprise');
  await field(page, 'Prescripteur').fill('Dr Martin');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
});

test('an item already stored "every 3.5 days" says how it is counted (R025)', async ({ page }) => {
  await seed(page, { id: 'patch', type: 'medication', name: 'Estradot', icon: 'medical', unit: 'comprimés', details: { dose: 1, doseUnit: 'comprimé', times: ['08:00'], everyDays: 3.5 } });
  await page.goto('item/patch');
  await expect(page.getByText('compté tous les 4 jours')).toBeVisible();
});

test('a reminder "every 3.5 days" is refused, not read as 35 (R025)', async ({ page }) => {
  await page.goto('reminder');
  await field(page, 'Titre').fill('Patch');
  await button(page, 'Répéter').or(page.getByRole('tab', { name: 'Répéter' })).first().tap();
  const every = field(page, 'Tous les (jours)');
  await every.pressSequentially('3.5');
  await expect(every).toHaveValue('3.5');
  await expect(await reason(page, every)).toContainText('Jours entiers seulement');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
});

test('the reminder form does not save a date it says is not one', async ({ page }) => {
  // As typed on a phone, where a date is a plain text field.
  const typeDate = async (label: string, value: string) => {
    const input = page.getByLabel(label, { exact: true });
    await input.evaluate((e: HTMLInputElement) => (e.type = 'text'));
    await input.fill(value);
    await expect(page.getByRole('alert')).toContainText('Date non comprise');
    await expect(button(page, 'Enregistrer')).toBeDisabled();
  };
  await page.goto('reminder');
  await field(page, 'Titre').fill('Pharmacie');
  await typeDate('Jour', '2026-02-31');

  await page.goto('reminder');
  await field(page, 'Titre').fill('Pharmacie');
  await button(page, 'Répéter').or(page.getByRole('tab', { name: 'Répéter' })).first().tap();
  await typeDate('Prochaine date', '31/12/2027');

  await page.goto('reminder');
  await field(page, 'Titre').fill('Pharmacie');
  await button(page, 'Répéter').or(page.getByRole('tab', { name: 'Répéter' })).first().tap();
  await field(page, 'Tous les (jours)').fill('7');
  const next = page.getByLabel('Prochaine date', { exact: true });
  const before = await next.inputValue();
  await typeDate('Fait le', '2027-02-29');
  // Nothing is worked out from a date that doesn't exist.
  await expect(next).toHaveValue(before);

  await page.goto('reminder?kind=appointment');
  await field(page, 'Consultation').fill('Dentiste');
  await typeDate('Date', '2026-02-31');
});

test('a "done on" date that was refused is not stored once its field is hidden', async ({ page }) => {
  await page.goto('reminder');
  await field(page, 'Titre').fill('Pharmacie');
  await button(page, 'Répéter').or(page.getByRole('tab', { name: 'Répéter' })).first().tap();
  await field(page, 'Tous les (jours)').fill('7');
  const done = page.getByLabel('Fait le', { exact: true });
  await done.evaluate((e: HTMLInputElement) => (e.type = 'text'));
  await done.fill('2027-02-29');
  // With a time, "done on" is no longer on screen.
  await field(page, 'Heure').fill('09:00');
  await expect(done).toHaveCount(0);
  await button(page, 'Enregistrer').tap();
  await expect
    .poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('remeed-reminders') ?? '{}').state?.reminders ?? []).find((r: { title: string }) => r.title === 'Pharmacie')))
    .toMatchObject({ time: '09:00' });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-reminders')!).state.reminders.find((r: { title: string }) => r.title === 'Pharmacie'));
  expect(saved.lastDone).toBeUndefined();
});

test('the history line does not move a change to a date that does not exist', async ({ page }) => {
  const changedAt = Date.now() - 4 * 86_400_000;
  await page.addInitScript((at) => {
    const sensor = { id: 'cgm', type: 'sensor', name: 'Dexcom G7', icon: 'pulse', unit: 'pcs', qty: 3, changeEveryDays: 10, lastChangedAt: at, createdAt: 1, leadDays: 3, minQty: 1, details: {} };
    localStorage.getItem('remeed-v1') ?? localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [sensor], moves: [] }, version: 2 }));
  }, changedAt);
  const changed = async () => (await stored(page))[0].lastChangedAt as number;
  await page.goto('item/cgm');
  await button(page, 'Changé').tap();
  const line = page.getByTestId('move');
  await line.getByRole('button', { name: /Ligne d’historique/ }).tap();
  const day = line.getByLabel('Changé le', { exact: true });
  const before = await changed();
  // As typed on a phone, where a date is a plain text field.
  await day.evaluate((e: HTMLInputElement) => (e.type = 'text'));
  await day.fill('2026-02-31');
  await expect(line.getByRole('alert')).toContainText('Date non comprise');
  expect(await changed()).toBe(before);
});
