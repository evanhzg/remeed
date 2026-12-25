import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

// The testers' steps of R009, R018, R044, R053, R077, R091 and R096.

const item = (id: string, name: string, extra: object = {}) => ({ id, name, icon: 'cube', unit: 'u', qty: 10, minQty: 1, leadDays: 7, createdAt: Date.now() - 1000, type: 'other', ...extra });

async function seed(page: Page, items: object[], prefs: object = {}) {
  await page.addInitScript(
    ({ items, prefs }) => {
      if (localStorage.getItem('seeded')) return;
      localStorage.setItem('seeded', '1');
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2, stockList: false, stockSort: 'urgency', ...prefs }, version: 0 }));
    },
    { items, prefs },
  );
}

const noDiabetes = (page: Page) =>
  page.addInitScript(() => localStorage.setItem('remeed-care', JSON.stringify({ state: { care: { conditions: [], measures: [], custom: [] }, tracks: [] }, version: 0 })));

const card = (page: Page, name: string) => page.getByTestId('item-card').filter({ hasText: name });
const rows = (page: Page) => page.getByTestId('stock-row');

test('an expiry date is typed on add, shown on the card, and changed on the item (R009)', async ({ page }) => {
  await page.goto('add');
  await page.getByRole('button', { name: /Autre Tout/ }).tap();
  await field(page, 'Nom').fill('EpiPen');
  await field(page, 'Quantité').fill('2');
  const expiry = field(page, 'Péremption (mois/année)');
  await expiry.fill('13/2029');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await expiry.fill('052029');
  await button(page, 'Enregistrer').tap();

  await expect(page.getByTestId('item-expiry')).toContainText('31 mai 2029');
  await button(page, 'Détails').tap();
  await expect(expiry).toHaveValue('05/2029');
  await expiry.fill('15/06/2029');
  await button(page, 'Enregistrer').tap();
  await page.goto('stock');
  await expect(card(page, 'EpiPen')).toContainText('15 juin 2029');
});

test('a long stock is searched, and sorted by expiry and by name, with no diabetes sort without diabetes (R018)', async ({ page }) => {
  await noDiabetes(page);
  const jars = Array.from({ length: 12 }, (_, n) => item(`j${n}`, `Bocal ${String(n).padStart(2, '0')}`));
  await seed(page, [...jars, item('z', 'Zeste', { expiresAt: Date.UTC(2029, 0, 31, 12) }), item('p', 'Pêches', { expiresAt: Date.UTC(2029, 5, 30, 12) })], { stockList: true });
  await page.goto('stock');

  await expect(button(page, 'Diabète')).toHaveCount(0);
  await button(page, 'Péremption').tap();
  await expect(rows(page).nth(0)).toContainText('Zeste');
  await expect(rows(page).nth(1)).toContainText('Pêches');
  await button(page, 'A–Z').tap();
  await expect(rows(page).first()).toContainText('Bocal 00');

  const search = page.getByRole('searchbox', { name: 'Chercher dans le stock' });
  await search.fill('pec');
  await expect(rows(page)).toHaveCount(1);
  await button(page, 'Cartes').tap();
  await expect(page.getByTestId('item-card')).toHaveCount(1);
  await search.fill('xyz');
  await expect(page.getByText('Rien ne correspond à « xyz ».')).toBeVisible();
});

test('2 vials and 3 injection pens are not low stock as soon as added (R044)', async ({ page }) => {
  await page.goto('add');
  await page.getByRole('button', { name: /Insuline Stylo/ }).tap();
  await field(page, 'Nom').fill('Fiasp');
  await button(page, 'Flacon').tap();
  await field(page, /^Quantité/).fill('2');
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Retour')).toBeVisible();

  await page.goto('add');
  await page.getByRole('button', { name: /Médicament/ }).tap();
  await field(page, 'Nom').fill('Humira');
  await field(page, 'Unité du stock').or(field(page, 'Unité')).first().fill('stylos');
  await field(page, 'Heure').fill('20:00');
  await field(page, 'Tous les (jours)').fill('14');
  await field(page, /^Quantité/).fill('3');
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Retour')).toBeVisible();

  await page.goto('stock');
  await expect(card(page, 'Fiasp')).toBeVisible();
  await expect(card(page, 'Humira')).toBeVisible();
  await expect(page.getByText('Stock bas')).toHaveCount(0);
  await expect(page.getByText('À prévoir')).toHaveCount(0);
});

test('the list takes one out in place and says the quantity once (R053)', async ({ page }) => {
  await seed(page, [item('a', 'Compresses', { qty: 3, unit: 'pcs' })], { stockList: true });
  await page.goto('stock');
  const row = rows(page).first();
  // "pcs" is said in French.
  await expect(row.getByText('unités')).toHaveCount(1);
  await row.getByRole('button', { name: 'Retirer 1 : Compresses' }).tap();
  await expect(row).toContainText('2');
  await expect(page).toHaveURL(/\/stock$/);
});

test('a fortnightly injection counts from the dose given, and item and reminder agree (R077)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00+01:00'));
  await page.goto('add');
  await page.getByRole('button', { name: /Médicament/ }).tap();
  await field(page, 'Nom').fill('Humira');
  await field(page, 'Heure').fill('20:00');
  await field(page, 'Tous les (jours)').fill('14');
  await page.getByLabel('Prochaine prise (ou une passée)').fill('2026-12-15');
  await field(page, /^Quantité/).fill('3');
  await button(page, 'Enregistrer').tap();

  await expect(page.getByText(/Prochaines\s: .*29 déc.*12 janv/)).toBeVisible();
  await button(page, 'Détails').tap();
  const next = page.getByLabel('Prochaine prise (ou une passée)');
  await expect(next).toHaveValue('2026-12-29');
  await button(page, 'Créer les rappels de prise').tap();

  // Moved on the item: the reminder follows.
  await next.fill('2027-01-02');
  await button(page, 'Enregistrer').tap();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-reminders')!).state.reminders.map((r: { nextDue: string }) => r.nextDue))).toEqual(['2027-01-02']);
  await button(page, 'Stock').tap();
  await expect(page.getByText(/Prochaines\s: .*2 janv.*16 janv/)).toBeVisible();
});

test('several items are added without leaving the form, by keyboard (R091)', async ({ page }) => {
  await page.goto('add');
  await page.getByRole('button', { name: /Autre Tout/ }).tap();
  await field(page, 'Nom').fill('Riz');
  await button(page, 'Enregistrer + un autre').tap();
  await expect(page.getByTestId('added')).toContainText('Riz');
  await expect(field(page, 'Nom')).toHaveValue('');
  await expect(field(page, 'Nom')).toBeFocused();

  // Now Enter saves and goes on.
  await field(page, 'Nom').fill('Pâtes');
  await field(page, 'Quantité').fill('4');
  await field(page, 'Quantité').press('Enter');
  await expect(page.getByTestId('added')).toContainText('Pâtes');
  await expect(field(page, 'Nom')).toHaveValue('');

  await page.goto('stock');
  await expect(card(page, 'Riz')).toBeVisible();
  await expect(card(page, 'Pâtes')).toContainText('4');
});

test('Enter saves a single item (R091)', async ({ page }) => {
  await page.goto('add');
  await page.getByRole('button', { name: /Autre Tout/ }).tap();
  await field(page, 'Nom').fill('Sel');
  await field(page, 'Nom').press('Enter');
  await expect(button(page, 'Retour')).toBeVisible();
});

test('without diabetes, a change cycle is set on add and the next change date shows (R096)', async ({ page }) => {
  await noDiabetes(page);
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00+01:00'));
  await page.goto('add');
  await page.getByRole('button', { name: /Autre Tout/ }).tap();
  await field(page, 'Nom').fill('Lentilles');
  await field(page, 'Quantité').fill('6');
  await field(page, 'Changer tous les (jours)').fill('30');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByText(/à changer .*24 janv/)).toBeVisible();
  await page.goto('stock');
  await expect(card(page, 'Lentilles')).toContainText(/Changer .*24 janv/);
});

test('a day and month without the year is refused, and the field says why (F-2)', async ({ page }) => {
  await page.goto('add');
  await page.getByRole('button', { name: /Autre Tout/ }).tap();
  await field(page, 'Nom').fill('Sirop');
  await field(page, 'Péremption (mois/année)').fill('12/03');
  await field(page, 'Nom').focus();
  await expect(page.getByRole('alert')).toContainText('passée depuis longtemps');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await field(page, 'Péremption (mois/année)').fill('2003-12-31');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
});

test('an estimated item says its estimate in the list, and its buttons name it (F-3, F-5)', async ({ page }) => {
  await seed(page, [item('a', 'Aiguilles', { qty: 20, unit: 'pcs', type: 'supply', usagePerDay: 1, createdAt: Date.now() - 5 * 86_400_000 })], { stockList: true });
  await page.goto('stock');
  const row = rows(page).first();
  await expect(row.getByTestId('estimate')).toContainText('15');
  await expect(row.getByRole('button', { name: 'Retirer 1 : Aiguilles' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Ajouter 1 : Aiguilles' })).toBeVisible();
});

test('the form emptied by “save + another” cannot be saved as it is (F-4)', async ({ page }) => {
  await page.goto('add');
  await page.getByRole('button', { name: /Consommable/ }).tap();
  await button(page, 'Enregistrer + un autre').tap();
  await expect(page.getByTestId('added')).toBeVisible();
  await expect(button(page, 'Enregistrer + un autre')).toBeDisabled();
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await field(page, /^Quantité/).fill('5');
  await expect(button(page, 'Enregistrer + un autre')).toBeEnabled();
});
