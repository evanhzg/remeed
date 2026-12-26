import type { Page } from '@playwright/test';
import { button, expect, field, test, CONFIRM_MS } from './fixtures';

const item = (id: string, name: string, type: string, qty: number, extra: object = {}) => ({ id, name, icon: 'cube', unit: 'u', qty, minQty: 1, leadDays: 7, createdAt: 1, type, ...extra });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-12T09:00:00Z') }); // 10:00 in Paris
  await page.addInitScript((items) => {
    if (!localStorage.getItem('remeed-v1')) localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
  }, [item('set', 'Cathéters', 'supply', 9), item('strip', 'Bandelettes', 'supply', 1), item('pill', 'Doliprane', 'medication', 20)]);
});

const state = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.state, key);
const qty = async (page: Page, id: string) => (await state(page, 'remeed-v1')).items.find((i: { id: string }) => i.id === id).qty;
const refill = async (page: Page) => ((await state(page, 'remeed-reminders'))?.reminders ?? []).map((r: { title: string; time: string; nextDue: string }) => `${r.title} ${r.time} ${r.nextDue}`);
const line = (page: Page, name: string) => page.getByTestId('pouch-line').filter({ hasText: name });
const undo = (page: Page) => page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler', exact: true });

/** A pouch of two sets, one strip and some sugar, all of it there. */
async function create(page: Page) {
  await page.goto('stock');
  await button(page, 'Trousses').tap();
  await expect(page).toHaveURL(/tab=pouches/);
  await button(page, 'Créer ma première trousse').tap();
  await field(page, 'Nom').fill('Trousse du sac');
  // What is often carried, among what is in the stock: not the tablets.
  await expect(page.getByTestId('pouch-offer')).toContainText('Cathéters, Bandelettes.');
  await button(page, 'Les cocher').tap();
  await expect(page.getByRole('checkbox', { name: 'Cathéters' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Doliprane' })).not.toBeChecked();
  await field(page, 'Combien il en faut : Cathéters').fill('2');
  await field(page, 'Autre chose').fill('Sucre');
  await button(page, 'Ajouter').tap();
  await expect(page.getByTestId('pouch-others')).toContainText('Sucre');
  await button(page, 'Enregistrer').tap();
  await expect(page).toHaveURL(/\/pouch\/(?!new)/);
}

test('make a pouch from the stock, use one, undo, use one again and put it back', async ({ page }) => {
  await create(page);
  await expect(page.getByTestId('page-summary')).toContainText('3 articles · complète');
  await expect(line(page, 'Cathéters')).toContainText('2/2');
  await expect(line(page, 'Sucre')).toContainText('1/1');
  expect(await qty(page, 'set')).toBe(9);
  expect(await refill(page)).toEqual([]);

  // Used: one less in the pouch and in the stock, and a reminder for tonight.
  await button(page, 'Utilisé : Cathéters').tap();
  await expect(line(page, 'Cathéters')).toContainText('1/2');
  await expect(page.getByTestId('pouch-missing')).toContainText('il en manque 1 · 7 à la maison');
  await expect.poll(() => qty(page, 'set')).toBe(8);
  await expect.poll(() => refill(page)).toEqual(['Compléter\u00a0: Trousse du sac 19:00 2027-01-12']);

  // As if nothing had happened.
  await undo(page).tap();
  await expect(line(page, 'Cathéters')).toContainText('2/2');
  await expect(page.getByTestId('pouch-missing')).toHaveCount(0);
  await expect.poll(() => qty(page, 'set')).toBe(9);
  await expect.poll(() => refill(page)).toEqual([]);

  // Said on Today and beside the tab, still there after a reload.
  await button(page, 'Utilisé : Cathéters').tap();
  await expect.poll(() => qty(page, 'set')).toBe(8);
  await page.goto('');
  await expect(page.getByTestId('bubble-pouches')).toContainText('1 à remettre');
  await expect(page.getByRole('link', { name: 'Trousse du sac · 1 à remettre' })).toBeVisible();
  await page.goto('stock?tab=pouches');
  await expect(button(page, 'Trousses · 1')).toBeVisible();
  const card = page.getByTestId('pouch-card');
  await expect(card).toContainText('1 à remettre');
  await expect(card).toContainText('Cathéters');

  // Put back: the stock is the same, the reminder is gone.
  await button(page, 'Tout remettre : Trousse du sac').tap();
  await expect(card).toContainText('Complète');
  await expect(button(page, 'Trousses')).toBeVisible();
  await expect.poll(() => refill(page)).toEqual([]);
  expect(await qty(page, 'set')).toBe(8);

  // The item's page says where they are, and leads to the pouch.
  await page.goto('item/set');
  await expect(page.getByTestId('item-pouches')).toContainText('Trousse du sac : 2 · à la maison : 6');
  await page.getByTestId('item-pouches').tap();
  await expect(line(page, 'Cathéters')).toContainText('2/2');
});

test('the last one used: none left at home, onto the pharmacy list; the reminder can be moved and turned off', async ({ page }) => {
  await create(page);
  await button(page, 'Utilisé : Bandelettes').tap();
  const missing = page.getByTestId('pouch-missing');
  await expect(missing).toContainText('Plus rien à la maison');
  await expect(button(page, 'Remettre : Bandelettes')).toHaveCount(0);
  await expect(button(page, 'Tout remettre')).toHaveCount(0);
  await missing.getByRole('button', { name: /Pharmacie/ }).tap();
  await expect.poll(async () => (await state(page, 'remeed-lists')).entries.map((e: { itemId?: string }) => e.itemId)).toContain('strip');

  await button(page, 'Rappel à 19:00 si quelque chose manque').tap();
  await field(page, 'Heure').fill('08:30');
  await button(page, "Enregistrer l’heure").tap();
  // That hour has passed today.
  await expect.poll(() => refill(page)).toEqual(['Compléter\u00a0: Trousse du sac 08:30 2027-01-13']);
  await button(page, 'Couper le rappel').tap();
  await expect.poll(() => refill(page)).toEqual([]);
  await expect(button(page, 'Pas de rappel')).toBeVisible();
});

test('take one out without using it, then delete the pouch: the stock does not change', async ({ page }) => {
  await create(page);
  await line(page, 'Cathéters').getByRole('button', { name: /^Cathéters/ }).tap();
  await button(page, "Sorti sans l’utiliser").tap();
  await expect(line(page, 'Cathéters')).toContainText('1/2');
  expect(await qty(page, 'set')).toBe(9);

  await button(page, 'Options : Trousse du sac').tap();
  await button(page, 'Supprimer la trousse').tap();
  await page.waitForTimeout(CONFIRM_MS);
  await button(page, 'Toucher encore pour supprimer').tap();
  await expect(page.getByText('Ce que vous avez toujours avec vous')).toBeVisible();
  await expect.poll(() => refill(page)).toEqual([]);
  expect(await qty(page, 'set')).toBe(9);
  await undo(page).tap();
  await expect(page.getByTestId('pouch-card')).toContainText('1 à remettre');
});
