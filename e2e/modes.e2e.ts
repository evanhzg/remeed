import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// The browser is on Paris time, the CI runner on UTC: the day is the browser's.
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [{ id: 'strips', name: 'Bandelettes', icon: 'cube', unit: 'u', qty: 50, minQty: 10, leadDays: 7, createdAt: Date.now(), type: 'other', usagePerDay: 4 }, { id: 'cream', name: 'Crème', icon: 'cube', unit: 'u', qty: 2, minQty: 1, leadDays: 7, createdAt: 1, type: 'other' }], moves: [] }, version: 2 }));
    localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: [{ id: 'r1', kind: 'basal', title: 'Insuline lente', time: '22:00', everyDays: 1, enabled: true }] }, version: 0 }));
  });
});

test('a trip: packing from the stock with its margin, the reminders in both clocks, a packing list', async ({ page }) => {
  await page.goto('follow?view=tools');
  await page.getByRole('button', { name: 'Voyage' }).tap();
  await expect(page).toHaveURL(/\/travel$/);
  await page.getByLabel('Où (facultatif)').fill('Tokyo');
  await page.getByLabel('Départ').fill(day(3));
  await page.getByLabel('Retour').fill(day(12));
  await page.getByRole('button', { name: 'Tokyo' }).tap();
  await page.getByRole('button', { name: 'Préparer un voyage' }).tap();

  await expect(page.getByTestId('trip')).toContainText('10 jours');
  const pack = page.getByTestId('trip-pack');
  // 4 a day × 10 days × 2.
  await expect(pack).toContainText('80 u · vous en avez 50');
  await expect(pack).toContainText('30 u manquants');
  await expect(pack).not.toContainText('Crème');
  await expect(page.getByTestId('trip-clock')).toContainText(/Insuline lente\s: 22:00 sur place · 1[45]:00 chez vous/);

  await page.getByRole('button', { name: 'Ajouter les manquants à la pharmacie' }).tap();
  await expect(page.getByText('1 ajoutés à la liste pharmacie')).toBeVisible();
  await page.getByRole('button', { name: 'Créer la liste de bagages' }).tap();
  await expect(page.getByText('Liste de bagages créée')).toBeVisible();
  const lists = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-lists') ?? '{}').state);
  const packing = lists.lists.find((l: { name: string }) => l.name === 'Bagages\u00a0: Tokyo');
  expect(packing).toBeTruthy();
  const items = lists.entries.filter((i: { listId: string }) => i.listId === packing.id);
  expect(items.find((i: { itemId?: string }) => i.itemId === 'strips')?.qty).toBe(80);
  expect(items.some((i: { text: string }) => i.text === 'Sucre pour les hypos')).toBe(true);

  // Today shows the trip coming, and what it still needs.
  await page.goto('');
  await expect(page.getByTestId('bubble-trip')).toContainText('Tokyo · J-3 · 1 à prévoir');
  await expect(page.getByRole('link', { name: 'Voyage : Tokyo dans 3 jours. 1 article à prévoir avant de partir' })).toBeVisible();
});

const sickReminders = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('remeed-reminders') ?? '{}').state.reminders.filter((r: { preset?: string }) => r.preset?.startsWith('sick:')).map((r: { time: string; title: string }) => `${r.time} ${r.title}`));
const savedModes = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-modes') ?? '{}').state?.modes);
const start = (page: Page) => page.getByRole('button', { name: 'Je suis malade : commencer' }).tap();

test('a sick day: a plan written ahead, check reminders while it lasts, all gone once better', async ({ page }) => {
  await page.goto('follow?view=tools');
  await page.getByRole('button', { name: 'Jour de maladie' }).tap();
  await expect(page).toHaveURL(/\/sick$/);
  await page.getByRole('button', { name: 'Écrire mon plan' }).tap();
  await page.getByLabel('Mon plan pour les jours de maladie').fill('Appeler le service si ça ne passe pas.');
  await page.getByRole('button', { name: 'Enregistrer le plan' }).tap();
  await expect(page.getByTestId('sick-plan')).toContainText('Appeler le service si ça ne passe pas.');

  await page.getByRole('button', { name: 'Un rappel toutes les 3 h · modifier' }).tap();
  await page.getByRole('button', { name: '4 h' }).tap();
  await start(page);
  await expect.poll(() => sickReminders(page)).toEqual(['08:00 Point santé', '12:00 Point santé', '16:00 Point santé', '20:00 Point santé']);
  await expect(page.getByTestId('sick-mode')).toContainText("Jour 1 · depuis aujourd’hui");

  await page.goto('');
  await expect(page.getByTestId('bubble-sick')).toContainText('Malade · ');
  await expect(page.getByRole('link', { name: /^Jour de maladie · jour 1\. Prochain point/ })).toBeVisible();
  await page.getByTestId('bubble-sick').tap();
  await expect(page.getByTestId('sick-plan')).toContainText('Appeler le service si ça ne passe pas.');
  await page.getByRole('button', { name: 'Ça va mieux : arrêter' }).tap();
  await expect.poll(() => sickReminders(page)).toEqual([]);
  // Nothing noted, the same day: nothing kept.
  await expect(page.getByTestId('sick-past')).toHaveCount(0);
  await page.goto('');
  await expect(page.getByTestId('bubble-sick')).toHaveCount(0);
});

test('a check: an implausible value saves nothing, a good one goes to the sick day and the log', async ({ page }) => {
  await page.goto('sick');
  await start(page);
  await page.getByLabel('Glycémie (mg/dL)').fill('9000');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).tap();
  await expect(page.getByRole('alert')).toContainText('Vérifiez ce chiffre');
  expect((await savedModes(page)).sick.checks).toBeUndefined();

  await page.getByLabel('Glycémie (mg/dL)').fill('180');
  await page.getByLabel('Température (°C)').fill('38,4');
  await page.getByRole('button', { name: "J’ai bu" }).tap();
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).tap();
  const list = page.getByTestId('sick-checks');
  await expect(list).toContainText('glycémie 180 mg/dL');
  await expect(list).toContainText('38,4 °C');
  const entries = () => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-diabetes') ?? '{}').state.entries.map((e: { value: number }) => e.value));
  await expect.poll(entries).toEqual([180]);

  await list.getByRole('button', { name: /Supprimer le point de/ }).tap();
  await expect.poll(entries).toEqual([]);
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  await expect(list).toContainText('glycémie 180 mg/dL');
  await expect.poll(entries).toEqual([180]);
});

test('stopping can be taken back: the sick day, its checks and its reminders return', async ({ page }) => {
  await page.goto('sick');
  await start(page);
  await page.getByLabel('Température (°C)').fill('38');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).tap();
  await page.getByRole('button', { name: 'Ça va mieux : arrêter' }).tap();
  await expect.poll(() => sickReminders(page)).toEqual([]);
  await expect(page.getByTestId('sick-past')).toBeVisible();
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  await expect(page.getByTestId('sick-checks')).toContainText('38 °C');
  await expect.poll(async () => (await sickReminders(page)).length).toBe(5);
  await expect(page.getByTestId('sick-past')).toHaveCount(0);
});
