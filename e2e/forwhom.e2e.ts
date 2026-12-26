import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

// PR14c (R068, R042): the person switch on Stock, Plan and Lists, "Who is remeed for?" on the welcome
// screen, and the vet for a pet. Today is never filtered.

const item = (id: string, name: string, extra: object = {}) => ({ id, name, icon: 'cube', unit: 'cp', qty: 12, minQty: 1, leadDays: 7, createdAt: Date.now() - 1000, type: 'other', ...extra });
const NOAH = { id: 'pnoah', name: 'Noah', color: '#4f7cdb' };
const MAMIE = { id: 'pmamie', name: 'Mamie', color: '#4e9a64' };
const FILOU = { id: 'pfilou', name: 'Filou', color: '#d0704a' };
const person = (t: typeof NOAH, kind = 'person') => ({ ...t, kind, at: 1 });

async function seed(page: Page, { people = [person(NOAH), person(MAMIE)] as object[] | null } = {}) {
  await page.addInitScript(
    ({ items, reminders, lists, people }) => {
      if (localStorage.getItem('forwhom-seeded')) return;
      localStorage.setItem('forwhom-seeded', '1');
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
      localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders, dismissed: [] }, version: 1 }));
      localStorage.setItem('remeed-lists', JSON.stringify({ state: { lists, entries: [] }, version: 0 }));
      if (people) localStorage.setItem('remeed-people', JSON.stringify({ state: { people: { main: { name: '', at: 1 }, list: people } }, version: 0 }));
    },
    {
      items: [item('n', 'Insuline Noah', people ? { for: NOAH } : {}), item('d', 'Doliprane', people ? { for: MAMIE } : {}), item('b', 'Bandelettes')],
      reminders: [
        { id: 'r1', kind: 'custom', title: 'Doliprane de Mamie', time: '00:01', everyDays: 1, enabled: true, createdAt: Date.now() - 86_400_000, updatedAt: 1, ...(people ? { for: MAMIE } : {}) },
        { id: 'r2', kind: 'custom', title: 'Goûter de Noah', time: '00:02', everyDays: 1, enabled: true, createdAt: Date.now() - 86_400_000, updatedAt: 1, ...(people ? { for: NOAH } : {}) },
      ],
      lists: [
        { id: 'l1', name: 'Courses de Noah', kind: 'todo', createdAt: 1, updatedAt: 1, ...(people ? { for: NOAH } : {}) },
        { id: 'l2', name: 'Courses de la maison', kind: 'todo', createdAt: 1, updatedAt: 2 },
        { id: 'l3', name: 'Supermarché', kind: 'groceries', createdAt: 1, updatedAt: 3 },
      ],
      people,
    },
  );
}

const sw = (page: Page) => page.getByTestId('person-switch').filter({ visible: true });
const card = (page: Page, name: string) => page.getByTestId('item-card').filter({ hasText: name });

test.describe('the switch', () => {
  test.use({ guest: true });

  test('Noah on Stock shows only his things on Stock, Plan and Lists, and a new item is his; Today shows everyone', async ({ page }) => {
    await seed(page);
    await page.goto('stock');
    await sw(page).getByRole('button', { name: 'Noah', exact: true }).tap();
    await expect(page.getByTestId('show-banner').filter({ visible: true })).toContainText('Noah seulement');
    await expect(card(page, 'Insuline Noah')).toBeVisible();
    await expect(card(page, 'Doliprane')).toHaveCount(0);
    await expect(card(page, 'Bandelettes')).toHaveCount(0);

    // Remembered, and the same on Plan and Lists.
    await page.reload();
    await expect(card(page, 'Insuline Noah')).toBeVisible();
    await expect(card(page, 'Doliprane')).toHaveCount(0);
    await page.goto('plan');
    await expect(page.getByText('Goûter de Noah').first()).toBeVisible();
    await expect(page.getByText('Doliprane de Mamie')).toHaveCount(0);
    await expect(page.getByTestId('show-banner').filter({ visible: true })).toContainText('Noah seulement');
    await page.goto('plan?tab=lists');
    await expect(page.getByText('Courses de Noah').first()).toBeVisible();
    await expect(page.getByText('Courses de la maison')).toHaveCount(0);
    // The shopping lists with no name hold everyone's to-buy entries: they stay.
    await expect(page.getByText('Supermarché').first()).toBeVisible();

    // A new item, with Noah shown, is for Noah.
    await page.goto('add');
    await page.getByRole('button', { name: /Autre/ }).first().tap();
    await field(page, 'Nom').fill('Sirop');
    await expect(page.getByTestId('for-row').getByRole('button', { name: 'Pour Noah', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await button(page, 'Enregistrer').tap();
    await expect(button(page, 'Retour')).toBeVisible();
    await page.goto('stock');
    await expect(card(page, 'Sirop').getByLabel('Pour Noah', { exact: true })).toBeVisible();

    // Show all brings everything back.
    await page.getByTestId('show-banner').filter({ visible: true }).getByRole('button', { name: 'Tout afficher' }).tap();
    await expect(card(page, 'Doliprane')).toBeVisible();
    await expect(card(page, 'Bandelettes')).toBeVisible();
    await expect(page.getByTestId('show-banner')).toHaveCount(0);
  });

  test('a box scanned while Noah is shown is Noah\'s', async ({ page }) => {
    await seed(page);
    await page.route('https://world.openfoodfacts.org/**', (route) => route.fulfill({ json: { status: 1, product: { product_name_fr: 'Pâte à tartiner', brands: 'Nutella' } } }));
    await page.goto('stock');
    await sw(page).getByRole('button', { name: 'Noah', exact: true }).tap();
    await button(page, 'Scanner').tap();
    await field(page, 'Code').fill('3017620422003');
    await button(page, 'Utiliser ce code').tap();
    await button(page, 'Ajouter au stock').tap();
    await expect(page.getByText('Pâte à tartiner Nutella : ajouté au stock')).toBeVisible();
    const last = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-v1')!).state.items.at(-1));
    expect(last.for).toEqual({ id: 'pnoah', name: 'Noah', color: '#4f7cdb' });
  });

  test('without anyone added, no switch and nothing hidden', async ({ page }) => {
    await seed(page, { people: null });
    await page.goto('stock');
    await expect(card(page, 'Doliprane')).toBeVisible();
    await expect(page.getByTestId('person-switch')).toHaveCount(0);
    await page.goto('plan');
    await expect(page.getByText('Doliprane de Mamie').first()).toBeVisible();
    await expect(page.getByTestId('person-switch')).toHaveCount(0);
  });
});

test.describe('who remeed is for, on the welcome screen', () => {
  test.use({ guest: true });

  test('"Someone I look after" with Noah: the next question is about Noah, and Noah is the main person', async ({ page }) => {
    await page.goto('welcome');
    await button(page, 'C’est parti').tap();
    await expect(page.getByText('Pour qui est remeed\u00a0?').first()).toBeVisible();
    await expect(page.getByText('Avec quoi vivez-vous\u00a0?')).toBeVisible();
    await page.getByRole('button', { name: 'Quelqu’un dont je m’occupe' }).tap();
    await field(page, 'Son prénom').fill('Noah');
    await expect(page.getByText('Avec quoi vit Noah\u00a0?')).toBeVisible();
    await button(page, 'Diabète').tap();
    await button(page, 'Suivant').tap();
    await page.goto('settings/people');
    await expect(field(page, 'Son prénom (vide\u00a0: «\u00a0Moi\u00a0»)')).toHaveValue('Noah');
  });

  test('"Me and others" adds a person from the welcome screen', async ({ page }) => {
    await page.goto('welcome');
    await button(page, 'C’est parti').tap();
    await page.getByRole('button', { name: 'Moi et d’autres' }).tap();
    await button(page, 'Ajouter une personne ou un animal').tap();
    const sheet = page.getByTestId('person-sheet');
    await field(page, 'Prénom').fill('Mamie');
    await sheet.getByRole('button', { name: 'Ajouter', exact: true }).tap();
    await expect(sheet).toHaveCount(0);
    await page.goto('settings/people');
    await expect(button(page, 'Mamie, Personne')).toBeVisible();
  });

  test('a name typed, then Skip, asks to keep it; Keep saves it', async ({ page }) => {
    await page.goto('welcome');
    await button(page, 'C’est parti').tap();
    await page.getByRole('button', { name: 'Quelqu’un dont je m’occupe' }).tap();
    await field(page, 'Son prénom').fill('Noah');
    // Enter keeps the step: the conditions are still to choose.
    await field(page, 'Son prénom').press('Enter');
    await expect(page.getByText('Avec quoi vit Noah\u00a0?')).toBeVisible();
    await button(page, 'Passer').tap();
    const ask = page.getByTestId('keep-name');
    await expect(ask).toContainText('Garder Noah\u00a0?');
    // Only its two answers go on.
    await expect(button(page, 'Suivant')).toBeHidden();
    await expect(button(page, 'Retour')).toBeHidden();
    await ask.getByRole('button', { name: 'Garder', exact: true }).tap();
    await expect(page).not.toHaveURL(/welcome/);
    await page.goto('settings/people');
    await expect(field(page, 'Son prénom (vide\u00a0: «\u00a0Moi\u00a0»)')).toHaveValue('Noah');
  });
});

test.describe('who remeed is for, when the name comes from elsewhere', () => {
  test.use({ guest: true });

  test('a name given meanwhile is taken up, and "Suivant" keeps it', async ({ page }) => {
    await page.goto('welcome');
    await button(page, 'C’est parti').tap();
    await expect(button(page, 'Moi')).toHaveAttribute('aria-pressed', 'true');
    // The account's name arrives while the step is open (another tab here; sync on a new phone).
    const other = await page.context().newPage();
    await other.goto('settings/people');
    await field(other, 'Son prénom (vide\u00a0: «\u00a0Moi\u00a0»)').fill('Noah');
    await other.close();
    await expect(field(page, 'Son prénom')).toHaveValue('Noah', { timeout: 10_000 });
    await button(page, 'Suivant').tap();
    await page.goto('settings/people');
    await expect(field(page, 'Son prénom (vide\u00a0: «\u00a0Moi\u00a0»)')).toHaveValue('Noah');
  });
});

test.describe('a pet', () => {
  test.use({ guest: true });

  test('its appointment offers the vet first, and no Doctolib', async ({ page }) => {
    await seed(page, { people: [person(FILOU, 'pet')] });
    await page.goto('reminder?kind=appointment');
    await expect(page.getByRole('button', { name: /Doctolib/ }).first()).toBeVisible();
    await page.getByTestId('for-row').getByRole('button', { name: 'Pour Filou', exact: true }).tap();
    await expect(page.getByRole('button', { name: 'Vétérinaire', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Doctolib/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Vétérinaire', exact: true }).tap();
    await expect(field(page, 'Type de rendez-vous').or(page.getByRole('textbox').first()).first()).toHaveValue('Vétérinaire');
  });
});

test.describe('signed in', () => {
  test('while Noah is shown, Plan offers no suggestion from the main person\'s conditions, and the calendar holds everyone', async ({ page }) => {
    await seed(page);
    await page.addInitScript(() => localStorage.getItem('remeed-show-for') || localStorage.setItem('remeed-show-for', JSON.stringify({ state: { show: 'pnoah' }, version: 0 })));
    await page.goto('plan');
    await expect(page.getByTestId('show-banner').filter({ visible: true })).toContainText('Noah seulement');
    await expect(page.getByTestId('suggestion-card').filter({ hasText: 'Insuline lente' })).toHaveCount(0);
    const file = page.waitForEvent('download');
    await button(page, 'Tout exporter (.ics)').tap();
    const ics = readFileSync((await (await file).path())!, 'utf8');
    expect(ics).toContain('Doliprane de Mamie');
    expect(ics).toContain('Goûter de Noah');
    await page.getByTestId('show-banner').filter({ visible: true }).getByRole('button', { name: 'Tout afficher' }).tap();
    await expect(page.getByTestId('suggestion-card').filter({ hasText: 'Insuline lente' })).toBeVisible();
  });

  test('Today is never filtered, and names whom a reminder is for', async ({ page }) => {
    await seed(page);
    await page.addInitScript(() => localStorage.getItem('remeed-show-for') || localStorage.setItem('remeed-show-for', JSON.stringify({ state: { show: 'pnoah' }, version: 0 })));
    await page.goto('./');
    const row = page.getByText('Doliprane de Mamie').first();
    await expect(row).toBeVisible();
    await expect(page.getByLabel('Pour Mamie', { exact: true }).first()).toBeVisible();
    await expect(page.getByTestId('show-banner')).toHaveCount(0);
  });

});

test.describe('in English', () => {
  test.use({ guest: true, locale: 'en-US' });

  test('past 5 people, one picker; in English the banner reads "Noah only · Show all" and wraps at 360 px with large text', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    const many = [NOAH, MAMIE, FILOU, ...['Léa', 'Paul', 'Inès'].map((name, i) => ({ id: `p${i}`, name, color: '#888888' }))].map((p) => person(p));
    await seed(page, { people: many });
    await page.goto('stock');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; } * { font-size: inherit; }' });
    await expect(sw(page).getByRole('button', { name: 'Noah', exact: true })).toHaveCount(0);
    await sw(page).getByRole('button', { name: /Show things for/ }).tap();
    await page.getByTestId('show-sheet').getByRole('button', { name: 'Noah', exact: true }).tap();
    const banner = page.getByTestId('show-banner').filter({ visible: true });
    await expect(banner).toContainText('Noah only');
    await expect(banner.getByRole('button', { name: 'Show all' })).toBeVisible();
    const box = await banner.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(361);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide).toBeLessThanOrEqual(360);
  });

  test('in English at 360 px with large text, the three answers stay whole', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto('welcome');
    await button(page, "Let's go").tap();
    await page.addStyleTag({ content: 'html { font-size: 200% !important; } * { font-size: inherit; }' });
    for (const name of ['Me', 'Someone I look after', 'Me and others']) {
      const chip = page.getByRole('button', { name, exact: true });
      await expect(chip).toBeVisible();
      const box = await chip.boundingBox();
      expect(box!.x + box!.width).toBeLessThanOrEqual(361);
    }
  });
});
