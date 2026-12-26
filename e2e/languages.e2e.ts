// Words, lists and languages: the testers' own steps (R017, R038, R039, R062, R079, R084, R087, R109).
import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

const entries = (page: Page) => page.getByTestId('list-entry');

async function newList(page: Page, name: string, kind: string) {
  await page.goto('plan?tab=lists');
  await button(page, 'Nouvelle liste').tap();
  await field(page, 'Nom de la liste').fill(name);
  await button(page, kind).tap();
  await button(page, 'Créer').tap();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

test('a to-do list keeps the words and speaks of tasks', async ({ page }) => {
  await newList(page, 'Papiers', 'À faire');
  const box = field(page, 'Ajouter une tâche');
  for (const text of ['15 janvier : déclarer la CAF', '3 rue Pasteur : déposer les clés', 'Rendre à Sam 20 €']) {
    await box.fill(text);
    await box.press('Enter');
  }
  for (const text of ['15 janvier : déclarer la CAF', '3 rue Pasteur : déposer les clés', 'Rendre à Sam 20 €']) await expect(entries(page).filter({ hasText: text })).toHaveCount(1);
  await expect(page.getByTestId('entry-price')).toHaveCount(0);
  await expect(page.getByTestId('page-summary').getByText('3 tâches restantes')).toBeVisible();
  await expect(button(page, /à la maison/i)).toHaveCount(0);
  await button(page, /^Modifier Rendre/).tap();
  await expect(field(page, 'Tâche')).toHaveValue('Rendre à Sam 20 €');
  await expect(field(page, /Prix|Unité|Marque/)).toHaveCount(0);
});

test('a grocery list splits a comma list, reads packs and adds to a row it has', async ({ page }) => {
  await newList(page, 'Marché', 'Courses');
  const box = field(page, 'Ajouter un article');
  const type = async (text: string) => {
    await box.fill(text);
    await box.press('Enter');
  };
  await type('tomates, oignons, ail');
  await expect(entries(page)).toHaveCount(3);
  await type('lait');
  await type('3x lait');
  await expect(entries(page)).toHaveCount(4);
  await expect(entries(page).filter({ hasText: 'Lait' })).toContainText('× 4');
  await type('eau 6x1,5L');
  await expect(entries(page).filter({ hasText: 'Eau' })).toContainText('6 × 1,5 L');
});

test('one of a thing is said in the singular, and the form names what is missing', async ({ page }) => {
  await page.goto('add');
  await page.getByRole('button', { name: /Capteur CGM/ }).tap();
  await field(page, 'Quantité').fill('2');
  await expect(page.getByTestId('save-why')).toHaveText('Pour enregistrer, remplissez : Modèle.');
  await page.getByRole('button', { name: /Médicament/ }).tap();
  await field(page, 'Nom').fill('Doliprane');
  await button(page, 'Seulement au besoin').tap();
  await field(page, /^Quantité/).fill('1');
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Retour')).toBeVisible();
  await page.goto('stock');
  const card = page.getByTestId('item-card').filter({ hasText: 'Doliprane' });
  await expect(card).toContainText('comprimé');
  await expect(card).not.toContainText('comprimés');
});

test('a glucose of 2000 is refused under its field, with the range', async ({ page }) => {
  await page.goto('log');
  await field(page, 'Glycémie (mg/dL)').fill('2000');
  await expect(page.getByRole('alert').filter({ hasText: 'Entrez entre 10 et 1000 mg/dL.' })).toBeVisible();
  await expect(field(page, 'Glycémie (mg/dL)')).toHaveAttribute('aria-invalid', 'true');
});

test('an unknown address says so, with a named way home', async ({ page }) => {
  await page.goto('nulle-part');
  await expect(page.getByText('Page introuvable')).toBeVisible();
  await button(page, 'Retour à l’accueil').tap();
  await expect(page).not.toHaveURL(/nulle-part/);
});

test('a task made by the old reading can have its price and unit taken off', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-lists')) return;
    const lists = [{ id: 'l', name: 'Papiers', kind: 'todo', createdAt: 1, updatedAt: 1 }];
    const entries = [{ id: 'e', listId: 'l', text: 'Rendre à Sam', price: 2000, qty: 2, unit: 'kg', done: false, createdAt: 1, updatedAt: 1 }];
    localStorage.setItem('remeed-lists', JSON.stringify({ state: { lists, entries, history: {}, prices: {}, seeded: true }, version: 0 }));
  });
  await page.goto('lists/l');
  await button(page, /^Modifier Rendre/).tap();
  await field(page, 'Prix (facultatif)').fill('');
  await field(page, 'Unité').fill('');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('entry-price')).toHaveCount(0);
  await expect(entries(page)).not.toContainText('kg');
});

test('"Other" gives neutral examples', async ({ page }) => {
  await page.goto('add');
  await page.getByText('Tout le reste').tap();
  await expect(field(page, 'Type')).toHaveAttribute('placeholder', 'taille 4, paquet de 40…');
});

test.describe('on a British phone', () => {
  test.use({ locale: 'en-GB' });

  test('the day comes before the month', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-24T13:18:00+01:00'));
    await page.goto('');
    await expect(page.getByText(/Thursday,? 24 December/)).toBeVisible();
  });
});

test.describe('on an American phone', () => {
  test.use({ locale: 'en-US' });

  test('"1,000" typed in a number step is a thousand', async ({ page }) => {
    await page.goto('plan');
    await button(page, 'Goals').tap();
    await button(page, 'New goal').tap();
    await field(page, 'Title').fill('Walk');
    await button(page, 'Create').tap();
    await button(page, 'Number').tap();
    await field(page, 'Target').fill('2000');
    await field(page, 'Unit').fill('km');
    await page.getByRole('textbox', { name: /one per line/i }).fill('Distance');
    await button(page, 'Add (1)').tap();
    const value = field(page, 'Distance: value');
    await value.fill('1,000');
    await value.press('Enter');
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  });


  test('dates and the clock are American, and so are the installed app’s words', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-24T13:18:00+01:00'));
    await page.goto('');
    await expect(page.getByText(/Thursday, December 24/)).toBeVisible();
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest-en.webmanifest');
    const manifest = await (await page.request.get('manifest-en.webmanifest')).json();
    expect(manifest.shortcuts.map((s: { name: string }) => s.name)).toEqual(['Log', 'Reminders']);
  });
});
