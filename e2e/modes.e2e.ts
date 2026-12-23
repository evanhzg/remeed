import { expect, test } from './fixtures';

// The browser is on Paris time, the CI runner on UTC: the day is the browser's.
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [{ id: 'strips', name: 'Bandelettes', icon: 'cube', unit: 'u', qty: 50, minQty: 10, leadDays: 7, createdAt: 1, type: 'other', usagePerDay: 4 }, { id: 'cream', name: 'Crème', icon: 'cube', unit: 'u', qty: 2, minQty: 1, leadDays: 7, createdAt: 1, type: 'other' }], moves: [] }, version: 2 }));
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
  await expect(page.getByTestId('trip-clock')).toContainText(/Insuline lente : 22:00 sur place · 1[45]:00 chez vous/);

  await page.getByRole('button', { name: 'Ajouter les manquants à la pharmacie' }).tap();
  await expect(page.getByText('1 ajoutés à la liste pharmacie')).toBeVisible();
  await page.getByRole('button', { name: 'Créer la liste de bagages' }).tap();
  await expect(page.getByText('Liste de bagages créée')).toBeVisible();
  const lists = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-lists') ?? '{}').state);
  const packing = lists.lists.find((l: { name: string }) => l.name === 'Bagages : Tokyo');
  expect(packing).toBeTruthy();
  const items = lists.entries.filter((i: { listId: string }) => i.listId === packing.id);
  expect(items.find((i: { itemId?: string }) => i.itemId === 'strips')?.qty).toBe(80);
  expect(items.some((i: { text: string }) => i.text === 'Sucre pour les hypos')).toBe(true);

  // Today shows the trip coming, and what it still needs.
  await page.goto('');
  await expect(page.getByTestId('trip-card')).toContainText('Voyage : Tokyo dans 3 jours');
  await expect(page.getByTestId('trip-card')).toContainText('1 article à prévoir');
});

test('a sick day: check reminders while it lasts, a plan written ahead, all gone once better', async ({ page }) => {
  await page.goto('follow?view=tools');
  await page.getByRole('button', { name: 'Jour de maladie' }).tap();
  await expect(page).toHaveURL(/\/sick$/);
  await page.getByLabel('Mon plan pour les jours de maladie').fill('Appeler le service si ça ne passe pas.');
  await page.getByRole('button', { name: 'Enregistrer le plan' }).tap();
  await expect(page.getByText('Enregistré', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '4 h' }).tap();
  await page.getByRole('button', { name: 'Je suis malade : commencer' }).tap();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-reminders') ?? '{}').state.reminders.filter((r: { preset?: string }) => r.preset?.startsWith('sick:')).map((r: { time: string; title: string }) => `${r.time} ${r.title}`));
  await expect.poll(saved).toEqual(['08:00 Point santé', '12:00 Point santé', '16:00 Point santé', '20:00 Point santé']);

  await page.goto('');
  await expect(page.getByTestId('sick-card')).toContainText('Jour de maladie depuis');
  await page.getByTestId('sick-card').tap();
  await expect(page.getByLabel('Mon plan pour les jours de maladie')).toHaveValue('Appeler le service si ça ne passe pas.');
  await page.getByRole('button', { name: 'Ça va mieux : arrêter' }).tap();
  await expect.poll(saved).toEqual([]);
  await page.goto('');
  await expect(page.getByTestId('sick-card')).toHaveCount(0);
});
