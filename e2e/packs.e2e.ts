import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

const card = (page: Page, name: string) => page.getByTestId('item-card').filter({ hasText: name });

async function addItem(page: Page, name: string, qty: string) {
  await page.goto('add');
  await page.getByRole('button', { name: /Autre Tout le reste/ }).tap();
  await field(page, 'Nom').fill(name);
  await field(page, /^Quantité/).fill(qty);
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Retour')).toBeVisible();
}

async function setBox(page: Page, size: string) {
  await button(page, 'Détails').tap();
  await field(page, 'Unités par boîte').fill(size);
  await button(page, 'Enregistrer').tap();
}

test('set a box size and add two boxes', async ({ page }) => {
  await addItem(page, 'Doliprane', '4');
  await setBox(page, '30');
  await page.goto('stock');
  const c = card(page, 'Doliprane');
  await expect(c.getByText('4', { exact: true })).toBeVisible();

  // On the item: one box per tap, or several at once.
  await c.getByRole('link').tap();
  const one = button(page, /^\+1 boîte \(30\)/);
  expect((await one.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await one.tap();
  await expect(page.getByText('+30 · 1 boîte')).toBeVisible();
  await button(page, 'Plus de boîtes').tap();
  await button(page, /^\+2 boîtes \(60\)/).tap();
  await expect(page.getByText('+60 · 2 boîtes')).toBeVisible();
  await expect(button(page, /^\+1 boîte \(30\)/)).toBeVisible();
});

test('create a pack, add it from quick add, then undo', async ({ page }) => {
  await addItem(page, 'Cathéters', '2');
  await addItem(page, 'Novorapid', '1');
  await setBox(page, '5');

  await page.goto('stock');
  const sheet = page.getByTestId('packs');
  await button(page, 'Packs').tap();
  await sheet.getByRole('button', { name: 'Nouveau pack', exact: true }).tap();
  await field(page, 'Nom du pack').fill('Livraison pharmacie');
  await sheet.getByRole('button', { name: 'Cathéters', exact: true }).tap();
  await field(page, 'Cathéters (pcs)').fill('10');
  await sheet.getByRole('button', { name: 'Novorapid', exact: true }).tap();
  await field(page, 'Novorapid (boîtes)').fill('3');
  await sheet.getByRole('button', { name: 'Enregistrer le pack', exact: true }).tap();
  await expect(sheet.getByTestId('pack')).toContainText('Livraison pharmacie');
  await sheet.getByRole('button', { name: 'Fermer', exact: true }).last().tap();

  // It survives a reload, and quick add leads to it.
  await page.reload();
  await button(page, 'Ajout rapide').tap();
  await page.getByTestId('quick-add').getByRole('button', { name: "Plus d’ajouts" }).tap();
  await page.getByTestId('quick-add').getByRole('button', { name: 'Pack', exact: true }).tap();
  await sheet.getByRole('button', { name: 'Ajouter le pack', exact: true }).tap();
  await expect(sheet).toContainText('+15');
  await field(page, 'Cathéters (pcs)').fill('8');
  await sheet.getByRole('button', { name: 'Ajouter au stock (2)', exact: true }).tap();

  await expect(card(page, 'Cathéters').getByText('10', { exact: true })).toBeVisible();
  await expect(card(page, 'Novorapid').getByText('16', { exact: true })).toBeVisible();
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler', exact: true }).tap();
  await expect(card(page, 'Cathéters').getByText('2', { exact: true })).toBeVisible();
  await expect(card(page, 'Novorapid').getByText('1', { exact: true })).toBeVisible();
});
