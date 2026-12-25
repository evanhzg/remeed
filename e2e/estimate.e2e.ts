// Stock counts that stay true: the testers' steps, replayed.
import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

const DAY = 86_400_000;
const card = (page: Page, name: string) => page.getByTestId('item-card').filter({ hasText: name });
const qtyOf = (page: Page, id: string) =>
  page.evaluate((i) => (JSON.parse(localStorage.getItem('remeed-v1')!).state.items as { id: string; qty: number }[]).find((x) => x.id === i)!.qty, id);
const item = (id: string, name: string, extra: object) => ({ id, name, icon: 'cube', unit: 'pcs', qty: 0, minQty: 0, leadDays: 7, createdAt: Date.now(), type: 'other', ...extra });
const seed = (page: Page, items: object[], more: Record<string, unknown> = {}) =>
  page.addInitScript(
    (all) => {
      for (const [key, value] of Object.entries(all)) if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    Object.fromEntries(Object.entries({ 'remeed-v1': { state: { items, moves: [] }, version: 2 }, ...more }).map(([k, v]) => [k, JSON.stringify(v)])),
  );

test('days left goes down as days pass, says it is an estimate, and is recounted in one tap (R007)', async ({ page }) => {
  await seed(page, [item('nappies', 'Couches', { qty: 84, usagePerDay: 9 }), item('statin', 'Atorvastatine', { qty: 16, usagePerDay: 1, unit: 'cp' })]);
  await page.goto('stock');
  await expect(card(page, 'Couches')).toContainText('≈ 9 jours');
  await expect(card(page, 'Atorvastatine')).toContainText('≈ 16 jours');

  await page.clock.setFixedTime(Date.now() + 12 * DAY);
  await page.reload();
  await expect(card(page, 'Couches')).toContainText('sans doute épuisé');
  await expect(card(page, 'Atorvastatine')).toContainText('≈ 4 jours');
  await expect(card(page, 'Atorvastatine').getByTestId('estimate')).toContainText('≈ 4 cp restants · compté il y a 12 jours');
  // The count itself is left as it was.
  expect(await qtyOf(page, 'statin')).toBe(16);

  await card(page, 'Atorvastatine').getByRole('button', { name: 'Recompter' }).tap();
  await expect(field(page, 'Quantité comptée')).toHaveValue('4');
  await button(page, 'Enregistrer').tap();
  await expect.poll(() => qtyOf(page, 'statin')).toBe(4);
  await page.goto('stock');
  await expect(card(page, 'Atorvastatine')).toContainText('≈ 4 jours');
  await expect(card(page, 'Atorvastatine').getByTestId('estimate')).toHaveCount(0);
});

test('an insulin past its days and 3 days of tablets come first, on Today and Stock (R016)', async ({ page }) => {
  await seed(page, [
    item('sensor', 'Capteur', { type: 'sensor', qty: 3, changeEveryDays: 10, lastChangedAt: Date.now() - 9 * DAY }),
    item('med', 'Metformine', { type: 'medication', unit: 'comprimé', qty: 6, details: { dose: 1, doseUnit: 'comprimé', times: ['08:00', '20:00'] } }),
    item('pen', 'NovoRapid', { type: 'insulin', unit: 'stylos', qty: 3, details: { openedAt: Date.now() - 40 * DAY } }),
  ]);
  for (const path of ['.', 'stock']) {
    await page.goto(path);
    await expect(page.getByTestId('item-card').first()).toContainText('NovoRapid');
    await expect(card(page, 'NovoRapid')).toContainText('périmé');
    await expect(card(page, 'Metformine')).toContainText('≈ 3 jours');
  }
});

test('insulin use is averaged over the days with a dose, and says how many (R029)', async ({ page }) => {
  const entry = (days: number, kind: string, value: number) => ({ id: `${kind}${days}`, kind, value, ...(kind === 'insulin' ? { insulin: 'rapid' } : {}), at: new Date(Date.now() - days * DAY).toISOString() });
  const entries = [...Array.from({ length: 12 }, (_, i) => entry(i + 1, 'glucose', 120)), entry(2, 'insulin', 30), entry(5, 'insulin', 30), entry(9, 'insulin', 30)];
  await seed(page, [item('pen', 'NovoRapid', { type: 'insulin', unit: 'stylos', qty: 3, details: { unitsPerContainer: 300 } })], { 'remeed-diabetes': { state: { entries }, version: 0 } });
  await page.goto('item/pen');
  await expect(page.getByText(/30 U\/jour d’après 3 jours notés/)).toBeVisible();
});

test('the real count is typed on the number itself, and can be undone (R031)', async ({ page }) => {
  await seed(page, [item('water', 'Eau', { qty: 36, unit: 'flacons' })]);
  await page.goto('item/water');
  await page.getByRole('button', { name: /flacons, saisir le nombre/ }).tap();
  const input = field(page, 'Saisir le nombre (flacons)');
  await input.fill('12');
  await input.press('Enter');
  await expect.poll(() => qtyOf(page, 'water')).toBe(12);
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler', exact: true }).tap();
  await expect.poll(() => qtyOf(page, 'water')).toBe(36);

  await page.goto('stock');
  await card(page, 'Eau').getByRole('button', { name: /flacons, saisir le nombre/ }).tap();
  await field(page, 'Saisir le nombre (flacons)').fill('5');
  await field(page, 'Saisir le nombre (flacons)').press('Enter');
  await expect.poll(() => qtyOf(page, 'water')).toBe(5);
});

test('spare sensors say how long they last and when to order (R102)', async ({ page }) => {
  await seed(page, [item('libre', 'Libre 3', { type: 'sensor', qty: 3, changeEveryDays: 14, lastChangedAt: Date.now() })]);
  await page.goto('stock');
  await expect(card(page, 'Libre 3')).toContainText('réserve : 42 jours');
  await expect(card(page, 'Libre 3')).toContainText('à commander avant le');
  await page.goto('item/libre');
  await expect(page.getByText(/réserve\s: 42 jours · à commander avant le/)).toBeVisible();
});

test('a daily use added long after the count applies from now, not to all that time', async ({ page }) => {
  await seed(page, [item('strips', 'Bandelettes', { qty: 50, createdAt: Date.now() - 180 * DAY })]);
  await page.goto('item/strips');
  await page.getByText('Détails', { exact: true }).tap();
  await field(page, /^Utilisé par jour/).fill('4');
  await button(page, 'Enregistrer').tap();
  await page.goto('stock');
  await expect(card(page, 'Bandelettes')).toContainText('≈ 12 jours');
  expect(await qtyOf(page, 'strips')).toBe(50);
});

test('an estimated item says its number is the last count, to the eye and to a screen reader', async ({ page }) => {
  await seed(page, [
    item('statin', 'Atorvastatine', { qty: 16, usagePerDay: 1, unit: 'cp', createdAt: Date.now() - 12 * DAY }),
    item('water', 'Eau', { qty: 36, unit: 'flacons' }),
    item('pen', 'NovoRapid', { type: 'insulin', unit: 'stylos', qty: 3, usagePerDay: 0.1, createdAt: Date.now() - 20 * DAY, details: { unitsPerContainer: 300 } }),
  ]);
  await page.goto('stock');
  await expect(card(page, 'Atorvastatine')).toContainText('dernier comptage');
  await expect(card(page, 'Atorvastatine').getByRole('button', { name: '16 cp, dernier comptage, saisir le nombre' })).toBeVisible();
  await expect(card(page, 'Eau').getByRole('button', { name: '36 flacons, saisir le nombre' })).toBeVisible();
  // The units left are those of the estimate, not of the three pens counted.
  await page.goto('item/pen');
  await expect(page.getByText('≈ 300 U restantes')).toBeVisible();
});
