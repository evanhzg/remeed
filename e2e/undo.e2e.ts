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
          { ...base, id: 'pen', type: 'insulin', name: 'NovoRapid', icon: 'eyedrop', unit: 'pens', qty: 4, details: { openedAt: changed + 1234 } },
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

type Stock = { items: { id: string; qty: number; lastChangedAt?: number; details?: { openedAt?: number } }[]; moves: { reason: string; at: number }[] };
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
  const line = page.getByTestId('move');
  // With the toast up, the line is scrolled clear of it and tapped, also on a short screen.
  await expect(toast(page)).toBeVisible();
  const open = line.getByRole('button', { name: /Ligne d’historique/ });
  await open.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await open.tap();
  await toast(page).getByRole('button', { name: 'C’était hier' }).tap();
  // The open line's day follows.
  await expect(line.getByLabel('Changé le')).toHaveValue(new Date(Date.now() - DAY).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }));
  await expect.poll(async () => Date.now() - (await itemOf(page, 'cgm'))!.lastChangedAt!).toBeGreaterThan(DAY - 60_000);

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

test('"Fait" on a change reminder is undone like "Changé"', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('seeded-change')) return;
    localStorage.setItem('seeded-change', '1');
    localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: [{ id: 'c', kind: 'change', title: 'Changer le capteur', itemId: 'cgm', enabled: true }], dismissed: [] }, version: 1 }));
  });
  await page.goto('plan?tab=reminders');
  await page.getByTestId('reminder-row').filter({ hasText: 'Changer le capteur' }).getByRole('button', { name: 'Fait' }).tap();
  await expect.poll(async () => (await itemOf(page, 'cgm'))!.qty).toBe(2);
  await undo(page);
  await expect.poll(async () => itemOf(page, 'cgm')).toMatchObject({ qty: 3, lastChangedAt: sensorChanged });
});

for (const [id, change] of [['cgm', 'Changé'], ['pen', /^(En ouvrir|Ouvrir)/]] as const) {
  test(`a change still gives its date back after the details of ${id} are saved`, async ({ page }) => {
    await page.goto(`item/${id}`);
    const before = (await itemOf(page, id))!;
    await button(page, change).tap();
    await expect.poll(async () => (await itemOf(page, id))!.qty).toBe(before.qty - 1);
    await button(page, 'Détails').tap();
    await field(page, 'Unité').fill('boîtes');
    await button(page, 'Enregistrer').tap();
    await button(page, 'Stock').tap();
    await page.getByTestId('move').getByRole('button', { name: /Ligne d’historique/ }).tap();
    await button(page, 'Annuler cette ligne').tap();
    await expect.poll(async () => itemOf(page, id)).toMatchObject({ qty: before.qty, ...(id === 'pen' ? { details: { openedAt: before.details!.openedAt } } : { lastChangedAt: sensorChanged }) });
  });
}

test('the live region is there before the message and only its content changes', async ({ page }) => {
  await page.goto('stock');
  await expect(card(page, 'Metformine')).toBeVisible();
  const region = page.getByTestId('toast-live');
  await expect(region).toHaveAttribute('aria-live', 'polite');
  await expect(region).toBeEmpty();
  const same = (await region.elementHandle())!;
  await card(page, 'Metformine').getByRole('button', { name: '−1' }).tap();
  await expect(toast(page)).toBeVisible();
  expect(await same.evaluate((el) => el.isConnected && el.textContent)).toContain('Metformine');
});

test('a sub-category removed in the sheet is undone from inside the dialog', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('seeded-cats')) return;
    localStorage.setItem('seeded-cats', '1');
    const saved = JSON.parse(localStorage.getItem('remeed-lists')!);
    saved.state.lists[0].cats = [{ name: 'Frais', subs: ['Yaourts'] }];
    localStorage.setItem('remeed-lists', JSON.stringify(saved));
  });
  await page.goto('lists/l');
  await button(page, 'Options de Courses').tap();
  await button(page, 'Catégories').tap();
  const dialog = page.getByRole('dialog', { name: 'Catégories' });
  const remove = button(page, 'Retirer Yaourts');
  if (!(await remove.isVisible())) await dialog.getByRole('button', { name: /^Frais/ }).tap();
  await remove.tap();
  await dialog.getByTestId('undo-toast').getByRole('button', { name: 'Annuler', exact: true }).tap();
  await expect(remove).toBeVisible();
});

test('a day typed digit by digit into the history is the day kept', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the date field is typed in by segment, as Chromium has it');
  await page.clock.setFixedTime(new Date('2026-12-24T12:00:00+01:00'));
  await page.addInitScript(() => {
    if (localStorage.getItem('seeded-changes')) return;
    localStorage.setItem('seeded-changes', '1');
    const saved = JSON.parse(localStorage.getItem('remeed-v1')!);
    const [a, b] = [Date.parse('2026-12-10T10:00:00+01:00'), Date.parse('2026-12-20T10:00:00+01:00')];
    saved.state.items[0].lastChangedAt = b;
    saved.state.moves = [
      { id: 'b', itemId: 'cgm', delta: -1, reason: 'change', at: b, was: { lastChangedAt: a } },
      { id: 'a', itemId: 'cgm', delta: -1, reason: 'change', at: a, was: {} },
    ];
    localStorage.setItem('remeed-v1', JSON.stringify(saved));
  });
  await page.goto('item/cgm');
  const line = page.getByTestId('move').first();
  await line.getByRole('button', { name: /Ligne d’historique/ }).tap();
  const field = line.getByLabel('Changé le');
  const changedOn = async () => new Date((await itemOf(page, 'cgm'))!.lastChangedAt!).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
  // Month, day, year: one step right of the first is the day.
  const typeDay = async (digits: string) => {
    await field.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type(digits, { delay: 150 });
  };
  await typeDay('15');
  await expect(field).toHaveValue('2026-12-15');
  await expect.poll(changedOn).toBe('2026-12-15');
  // Before the earlier change: held on its day, and the field says so once left.
  await field.blur();
  await typeDay('05');
  await field.blur();
  await expect(field).toHaveValue('2026-12-10');
  await expect.poll(changedOn).toBe('2026-12-10');
});
