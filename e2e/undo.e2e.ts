import type { Page } from '@playwright/test';
import { button, CONFIRM_MS, expect, field, test } from './fixtures';

const DAY = 86_400_000;
const card = (page: Page, name: string) => page.getByTestId('item-card').filter({ hasText: name });
const toast = (page: Page) => page.getByTestId('undo-toast');
const undo = (page: Page) => toast(page).getByRole('button', { name: 'Annuler', exact: true }).tap();
const stored = <T,>(page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).state, key) as Promise<T>;

const sensorChanged = Date.now() - 4 * DAY;

/** A sensor, pills and their reminder, a shopping list, a trip and two questionnaire results. */
async function seed(page: Page) {
  await page.addInitScript((changed) => {
    const put = (key: string, state: unknown, version = 0) => localStorage.getItem(key) ?? localStorage.setItem(key, JSON.stringify({ state, version }));
    const base = { createdAt: 1, leadDays: 3, minQty: 1 };
    put(
      'remeed-v1',
      {
        items: [
          { ...base, id: 'cgm', type: 'sensor', name: 'Dexcom G7', icon: 'pulse', unit: 'pcs', qty: 3, changeEveryDays: 10, lastChangedAt: changed, details: {} },
          { ...base, id: 'pills', type: 'medication', name: 'Metformine', icon: 'medical', unit: 'cp', qty: 40, usagePerDay: 2 },
        ],
        moves: [],
      },
      2,
    );
    put('remeed-reminders', { reminders: [{ id: 'r', kind: 'other', title: 'Prendre Metformine', time: '20:00', enabled: true, itemId: 'pills', uses: 1, preset: 'med:pills:20:00' }], dismissed: [] }, 1);
    const entry = (id: string, text: string, done: boolean, order: number) => ({ id, listId: 'l', text, done, ...(done ? { doneAt: 1 } : {}), createdAt: 1, updatedAt: 2, order });
    put('remeed-lists', { lists: [{ id: 'l', name: 'Courses', kind: 'groceries', createdAt: 1, updatedAt: 2, order: 1 }], entries: [entry('e1', 'Lait', false, 1), entry('e2', 'Pain', true, 2), entry('e3', 'Riz', true, 3)], history: {}, prices: {}, seeded: true, pharmacySeeded: true });
    put('remeed-modes', { modes: { trips: [{ id: 't', name: 'Rome', from: '2027-03-01', to: '2027-03-05', margin: 2 }] } });
    const test = (id: string, at: string) => ({ id, kind: 'phq9', at, answers: [1, 0, 0, 0, 0, 0, 0, 0, 0] });
    // The fixtures already wrote a care profile, without results.
    if (!localStorage.getItem('seeded-care')) {
      localStorage.removeItem('remeed-care');
      localStorage.setItem('seeded-care', '1');
    }
    put('remeed-care', { care: { conditions: ['diabetes'], measures: [], custom: [] }, tracks: [test('q2', '2026-12-10T10:00:00.000Z'), test('q1', '2026-11-10T10:00:00.000Z')] });
  }, sensorChanged);
}

type Stock = { items: { id: string; qty: number; lastChangedAt?: number }[]; moves: { reason: string; at: number }[] };
const itemOf = async (page: Page, id: string) => (await stored<Stock>(page, 'remeed-v1')).items.find((i) => i.id === id);

test.beforeEach(async ({ page }) => seed(page));

test('quick −1 taps and "Changé" are undone from the stock, with the date of the last change', async ({ page }) => {
  await page.goto('stock');
  const pills = card(page, 'Metformine');
  for (let i = 0; i < 4; i++) await pills.getByRole('button', { name: '−1' }).tap();
  await expect(pills).toContainText('36');
  await expect(toast(page)).toContainText('Metformine : −4 cp');
  await undo(page);
  await expect(pills).toContainText('40');
  await expect(toast(page)).toHaveCount(0);

  const sensor = card(page, 'Dexcom G7');
  await sensor.getByRole('link').tap();
  await button(page, 'Changé').tap();
  await expect(toast(page)).toContainText('Dexcom G7 : changé');
  await undo(page);
  await expect.poll(async () => itemOf(page, 'cgm')).toMatchObject({ qty: 3, lastChangedAt: sensorChanged });
});

test('a change can be said to be of yesterday, re-dated or taken back from the history', async ({ page }) => {
  await page.goto('item/cgm');
  await button(page, 'Changé').tap();
  await toast(page).getByRole('button', { name: 'C’était hier' }).tap();
  await expect.poll(async () => Date.now() - (await itemOf(page, 'cgm'))!.lastChangedAt!).toBeGreaterThan(DAY - 60_000);

  const line = page.getByTestId('move');
  await line.getByRole('button', { name: /Ligne d’historique/ }).tap();
  const day = new Date(Date.now() - 2 * DAY).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  await line.getByLabel('Changé le').fill(day);
  await expect.poll(async () => new Date((await itemOf(page, 'cgm'))!.lastChangedAt!).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' })).toBe(day);
  await button(page, 'Annuler cette ligne').tap();
  await expect.poll(async () => itemOf(page, 'cgm')).toMatchObject({ qty: 3, lastChangedAt: sensorChanged });
  await expect(line).toHaveCount(0);
});

test('+10 is undone, and the count can be set at any time', async ({ page }) => {
  await page.goto('item/pills');
  await button(page, '+10').tap();
  await undo(page);
  await expect.poll(async () => (await itemOf(page, 'pills'))!.qty).toBe(40);
  // The pills are followed by a reminder: no intake ticked for days, so it asks.
  await page.getByRole('button', { name: /^Corriger/ }).tap();
  await field(page, 'Quantité comptée').fill('12');
  await button(page, 'Enregistrer').tap();
  await expect.poll(async () => (await itemOf(page, 'pills'))!.qty).toBe(12);
  await undo(page);
  await expect.poll(async () => (await itemOf(page, 'pills'))!.qty).toBe(40);
});

test('a double tap does not delete an item; a deleted one comes back with its reminder', async ({ page }) => {
  await page.goto('item/pills');
  await expect(button(page, 'Supprimer')).toBeVisible();
  // Twice on the same spot, 120 ms apart: the clock is held, so a busy machine can't stretch it.
  const at = Date.now();
  await page.clock.setFixedTime(at);
  const box = (await button(page, 'Supprimer').boundingBox())!;
  const tap = () => page.touchscreen.tap(box.x + box.width - 20, box.y + box.height / 2);
  await tap();
  await page.clock.setFixedTime(at + 120);
  await tap();
  await expect(button(page, 'Toucher encore pour supprimer')).toBeVisible();
  expect(await itemOf(page, 'pills')).toBeDefined();

  await page.clock.setFixedTime(at + CONFIRM_MS);
  await button(page, 'Toucher encore pour supprimer').tap();
  await expect.poll(async () => itemOf(page, 'pills')).toBeUndefined();
  await undo(page);
  await expect.poll(async () => itemOf(page, 'pills')).toMatchObject({ qty: 40 });
  await expect.poll(async () => (await stored<{ reminders: { id: string }[] }>(page, 'remeed-reminders')).reminders.map((r) => r.id)).toEqual(['r']);
});

test('a deleted entry and "Vider les cochés" are undone', async ({ page }) => {
  await page.goto('lists/l');
  const texts = async () => (await stored<{ entries: { text: string }[] }>(page, 'remeed-lists')).entries.map((e) => e.text).sort();
  await page.getByRole('button', { name: /Lait/ }).filter({ hasNot: page.getByRole('checkbox') }).first().tap();
  await page.getByTestId('entry-sheet').getByRole('button', { name: 'Supprimer' }).tap();
  await expect.poll(texts).toEqual(['Pain', 'Riz']);
  await undo(page);
  await expect.poll(texts).toEqual(['Lait', 'Pain', 'Riz']);

  await button(page, 'Vider les cochés').tap();
  await expect.poll(texts).toEqual(['Lait']);
  await undo(page);
  await expect.poll(texts).toEqual(['Lait', 'Pain', 'Riz']);
});

test('a deleted trip and questionnaire result are undone', async ({ page }) => {
  await page.goto('travel');
  await button(page, 'Modifier').tap();
  await button(page, 'Supprimer ce voyage').tap();
  await expect(toast(page)).toContainText('Voyage supprimé');
  await undo(page);
  await expect(page.getByTestId('trip')).toContainText('Rome');

  await page.goto('questionnaire/phq9');
  const rows = page.getByRole('button', { name: /^Supprimer ce résultat/ });
  await rows.first().tap();
  await expect(rows).toHaveCount(1);
  // The last one too: the questions come up, and undo brings the results back.
  await rows.first().tap();
  await expect(page.getByTestId('question-1')).toBeVisible();
  await undo(page);
  await expect(page.getByTestId('test-result')).toBeVisible();
});
