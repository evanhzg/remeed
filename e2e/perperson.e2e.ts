import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

// PR14d (R081): the summary for the doctor, the stock to share and the emergency card, per person.

const NOW = Date.now();
const med = (id: string, name: string, extra: object = {}) => ({ id, name, icon: 'medkit', unit: 'comprimé', qty: 12, minQty: 2, leadDays: 3, createdAt: NOW - 1000, type: 'medication', usagePerDay: 2, ...extra });
const MAMIE = { id: 'pmamie', name: 'Mamie', color: '#4e9a64' };
const FILOU = { id: 'pfilou', name: 'Filou', color: '#d0704a' };

async function seed(page: Page) {
  await page.addInitScript(
    ({ items, people }) => {
      if (localStorage.getItem('perperson-seeded')) return;
      localStorage.setItem('perperson-seeded', '1');
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
      localStorage.setItem('remeed-people', JSON.stringify({ state: { people }, version: 0 }));
    },
    {
      items: [med('d', 'Doliprane', { for: MAMIE }), med('k', 'Kardégic', { for: MAMIE }), med('v', 'Ventoline'), { ...med('b', 'Bandelettes'), type: 'supply', qty: 1, minQty: 5, usagePerDay: undefined, for: MAMIE }],
      people: { main: { name: '', at: 1 }, list: [{ ...MAMIE, kind: 'person', at: 1, conditions: ['parkinson'] }, { ...FILOU, kind: 'pet', at: 1 }] },
    },
  );
}

const report = (page: Page) => page.getByTestId('report');
const choice = (page: Page, name: string) => page.getByTestId('person-choice').getByRole('button', { name, exact: true });

test('a summary for Mamie lists only her treatments; one unticked is left out; "Ce qui reste" adds what is left', async ({ page }) => {
  await seed(page);
  await page.goto('report');
  // The main person's summary: their own treatment, not Mamie's.
  await expect(report(page)).toContainText('Ventoline');
  await expect(report(page)).not.toContainText('Doliprane');

  await choice(page, 'Mamie').tap();
  await expect(report(page)).toContainText('Pour Mamie');
  await expect(report(page)).toContainText('Parkinson');
  await expect(report(page)).toContainText('Doliprane');
  await expect(report(page)).toContainText('Kardégic');
  await expect(report(page)).not.toContainText('Ventoline');

  await page.getByTestId('report-lines').getByRole('checkbox', { name: /Kardégic/ }).tap();
  await expect(report(page)).not.toContainText('Kardégic');
  await expect(report(page)).toContainText('Doliprane');

  await button(page, 'Ce qui reste').tap();
  await expect(report(page)).toContainText(/Doliprane.*\(12 comprimés, environ 6 jours, jusqu’au /);
});

test('Mamie\'s emergency card has her name, her treatments and her contacts; the main card stays as it was; a pet\'s has no blood group', async ({ page }) => {
  await seed(page);
  await page.goto('emergency');
  await expect(button(page, 'Remplir ma carte')).toBeVisible();
  await choice(page, 'Mamie').tap();
  await button(page, 'Remplir la carte de Mamie').tap();
  await expect(field(page, 'Nom').first()).toHaveValue('Mamie');
  const meds = page.getByTestId('emergency-meds');
  await expect(meds.getByRole('button', { name: 'Doliprane' })).toHaveAttribute('aria-pressed', 'true');
  await expect(meds.getByRole('button', { name: 'Ventoline' })).toHaveCount(0);
  await field(page, 'Allergies').fill('Pénicilline');
  await button(page, 'Enregistrer').tap();
  const card = page.getByTestId('emergency-card');
  await expect(card).toContainText('Mamie');
  await expect(card).toContainText('Pénicilline');
  await expect(card).toContainText('Doliprane');

  // Kept, and the main person's card untouched.
  await page.reload();
  await expect(button(page, 'Remplir ma carte')).toBeVisible();
  await choice(page, 'Mamie').tap();
  await expect(page.getByTestId('emergency-card')).toContainText('Pénicilline');

  await choice(page, 'Filou').tap();
  await button(page, 'Remplir la carte de Filou').tap();
  await expect(page.getByText('Groupe sanguin')).toHaveCount(0);
  await expect(page.getByPlaceholder('Vétérinaire')).toBeVisible();
});

test('"Partager le stock" for Mamie: what is left of each, until when, and what to buy', async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => void ((window as unknown as { copied: string }).copied = t) }, configurable: true });
  });
  await page.goto('stock');
  await page.getByTestId('person-switch').filter({ visible: true }).getByRole('button', { name: 'Mamie', exact: true }).tap();
  await button(page, 'Partager le stock').tap();
  await expect(page.getByText('Copié\u00a0: collez-le dans un message.')).toBeVisible();
  const text = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(text.split('\n')[0]).toBe('Stock de Mamie');
  expect(text).toMatch(/• Doliprane\u00a0: 12 comprimés, environ 6 jours, jusqu’au /);
  expect(text).toContain('À acheter\n• Bandelettes');
  expect(text).not.toContain('Ventoline');
});

test.describe('in English', () => {
  test.use({ locale: 'en-US' });

  test('at 360 px with large text, the summary\'s choices and lines stay whole', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await seed(page);
    await page.goto('report');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; } * { font-size: inherit; }' });
    await choice(page, 'Mamie').tap();
    await expect(report(page)).toContainText('For Mamie');
    await button(page, 'What’s left').tap();
    const line = page.getByTestId('report-lines').getByRole('checkbox', { name: /Doliprane/ });
    await expect(line).toBeVisible();
    const box = await line.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(361);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});
