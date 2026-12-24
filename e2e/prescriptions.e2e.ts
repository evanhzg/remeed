import { button, expect, test, CONFIRM_MS } from './fixtures';

const rx = (id: string, o: object) => ({ id, name: id, from: '2027-01-12', fills: 6, done: 0, every: 28, items: [], ...o });
const seed = (list: object[]) =>
  JSON.stringify({ state: { list }, version: 0 });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-12T09:00:00Z') }); // 10:00 in Paris
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-v1')) return;
    const item = { id: 'm', name: 'Ventoline', icon: 'cube', unit: 'pcs', qty: 40, minQty: 1, leadDays: 2, createdAt: 1, type: 'medication', usagePerDay: 1 };
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [item], moves: [] }, version: 2 }));
  });
});

test('add a prescription, pick it up, undo, and it stays after a reload', async ({ page }) => {
  await page.goto('follow?view=tools');
  await button(page, 'Vos ordonnances').tap();
  await expect(page.getByText('Aucune ordonnance')).toBeVisible();
  await button(page, 'Ajouter une ordonnance').tap();
  await page.getByLabel('Nom', { exact: true }).fill('Asthme');
  await page.getByTestId('rx-items').getByRole('button', { name: 'Ventoline' }).tap();
  await page.getByTestId('rx-fills').getByRole('button', { name: '−1' }).tap();
  await button(page, 'Enregistrer').tap();

  const card = page.getByTestId('rx-card');
  await expect(card).toContainText("Délivrance 1 sur 5 · aujourd'hui");
  await expect(page.getByTestId('rx-trip')).toContainText("aujourd'hui");
  await button(page, "Récupérée aujourd'hui").tap();
  await expect(card).toContainText('Délivrance 2 sur 5 · dès le mardi 9 février');
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  await expect(card).toContainText('Délivrance 1 sur 5');
  await button(page, "Récupérée aujourd'hui").tap();
  await page.reload();
  await expect(card).toContainText('Délivrance 2 sur 5');
  await expect(card.getByRole('link', { name: 'Ventoline' })).toBeVisible();
});

test('close pick-ups make one trip, also on Today', async ({ page }) => {
  await page.addInitScript((v) => localStorage.setItem('remeed-prescriptions', v), seed([rx('Asthme', {}), rx('Diabète', { from: '2027-01-15', fills: 1 }), rx('Peau', { from: '2027-02-20' })]));
  await page.goto('prescriptions');
  const trip = page.getByTestId('rx-trip');
  await expect(trip).toContainText('vendredi 15 janvier');
  await expect(trip).toContainText('Asthme, Diabète');
  await expect(trip).toContainText('2 délivrances en un seul passage');
  await expect(page.getByTestId('rx-card').filter({ hasText: 'Diabète' })).toContainText('Dernière délivrance');
  await page.goto('');
  const today = page.getByTestId('pharmacy-trip');
  await expect(today).toContainText('dès le vendredi 15 janvier');
  await expect(today).not.toContainText('Peau');
  await today.getByRole('button', { name: 'Vos ordonnances' }).tap();
  await expect(page).toHaveURL(/prescriptions$/);
});

test('edit, and delete after a second tap', async ({ page }) => {
  await page.addInitScript((v) => localStorage.getItem('remeed-prescriptions') ?? localStorage.setItem('remeed-prescriptions', v), seed([rx('Asthme', { done: 2, last: '2027-01-05' })]));
  await page.goto('prescriptions');
  await expect(page.getByTestId('rx-card')).toContainText('Délivrance 3 sur 6 · dès le mardi 2 février');
  await button(page, 'Modifier Asthme').tap();
  await expect(page.getByLabel('Dernière délivrance le')).toHaveValue('2027-01-05');
  await button(page, '90 jours').tap();
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('rx-card')).toContainText('dès le lundi 5 avril');
  await button(page, 'Modifier Asthme').tap();
  await button(page, 'Supprimer cette ordonnance').tap();
  await page.waitForTimeout(CONFIRM_MS);
  await button(page, 'Supprimer cette ordonnance ?').tap();
  await expect(page.getByText('Aucune ordonnance')).toBeVisible();
});

test('the last pick-up offers a reminder to book the doctor, which does not name the prescription', async ({ page }) => {
  await page.addInitScript((v) => localStorage.getItem('remeed-prescriptions') ?? localStorage.setItem('remeed-prescriptions', v), seed([rx('Asthme', { id: 'rx-1', fills: 2, done: 1, last: '2027-01-05' }), rx('Peau', { from: '2027-03-20' })]));
  await page.goto('prescriptions');
  const ask = button(page, 'Me rappeler de prendre rendez-vous');
  await expect(ask).toHaveCount(1);
  await ask.tap();
  await expect(page.getByTestId('rx-card').filter({ hasText: 'Asthme' })).toContainText('Rappel pour prendre rendez-vous : mardi 9 février');
  await expect(ask).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('rx-card').filter({ hasText: 'Asthme' })).toContainText('mardi 9 février');
  const reminders = await page.evaluate(() => localStorage.getItem('remeed-reminders'));
  expect(reminders).toContain('ordonnance à renouveler');
  expect(reminders).not.toContain('Asthme');
});

test('a photo of the prescription stays on this device and opens from its card', async ({ page }) => {
  await page.addInitScript((v) => localStorage.getItem('remeed-prescriptions') ?? localStorage.setItem('remeed-prescriptions', v), seed([rx('Asthme', { id: 'rx-1' })]));
  await page.goto('prescription?id=rx-1');
  const sent: string[] = [];
  page.on('request', (r) => r.method() !== 'GET' && sent.push(r.url()));
  const jpeg = Buffer.from(
    (await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 1600;
      c.height = 2200;
      const x = c.getContext('2d')!;
      x.fillStyle = '#fff';
      x.fillRect(0, 0, 1600, 2200);
      x.fillStyle = '#123';
      x.fillRect(100, 100, 900, 80);
      return c.toDataURL('image/jpeg', 0.9);
    })).split(',')[1],
    'base64',
  );
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Prendre ou ajouter une photo').tap();
  await (await chooser).setFiles({ name: 'ordonnance.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await expect(page.getByTestId('rx-photo-thumb')).toBeVisible();
  await button(page, 'Enregistrer').tap();
  await expect(page).toHaveURL(/\/prescriptions$/);
  await button(page, "Voir l'ordonnance").tap();
  await expect(page.getByTestId('photo-full')).toBeVisible();
  await page.getByTestId('photo-full').click();
  await expect(page.getByTestId('photo-full')).toHaveCount(0);
  // Kept after a reload, never sent, never in the app's own storage.
  await page.reload();
  await expect(button(page, "Voir l'ordonnance")).toBeVisible();
  expect(sent).toEqual([]);
  expect(await page.evaluate(() => Object.values(localStorage).some((v) => v.includes('/9j/')))).toBe(false);
  // Removed with the photo button, then gone from the card.
  await page.goto('prescription?id=rx-1');
  await button(page, 'Retirer la photo').tap();
  await button(page, 'Enregistrer').tap();
  await expect(page).toHaveURL(/\/prescriptions$/);
  await expect(button(page, "Voir l'ordonnance")).toHaveCount(0);
});

test('a pick-up offers its boxes for the stock: as many as last time, to confirm, and undone in one tap', async ({ page }) => {
  await page.addInitScript(() => {
    const box = { size: 30 };
    const item = (id: string, name: string, more = {}) => ({ id, name, icon: 'cube', unit: 'pcs', qty: 5, minQty: 1, leadDays: 2, createdAt: 1, type: 'medication', ...more });
    const moves = [{ id: 'mv', itemId: 'a', delta: 60, reason: 'restock', at: 1767000000000, boxes: 2 }];
    if (!localStorage.getItem('seeded')) localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [item('a', 'Capteurs', { box }), item('b', 'Bandelettes', { box }), item('c', 'Coton')], moves }, version: 2 }));
    localStorage.setItem('seeded', '1');
  });
  await page.addInitScript((v) => localStorage.setItem('remeed-prescriptions', v), seed([rx('Diabète', { items: ['a', 'b', 'c'] })]));
  await page.goto('prescriptions');
  await button(page, "Récupérée aujourd'hui").tap();
  const ask = page.getByTestId('rx-boxes');
  await expect(ask).toContainText('2 boîtes (60)');
  await expect(ask).toContainText('1 boîte (30)');
  await expect(ask).toContainText('Coton');
  await ask.getByRole('button', { name: /^Bandelettes : .*moins/i }).tap();
  const qty = () => page.evaluate(() => (JSON.parse(localStorage.getItem('remeed-v1')!).state.items as { qty: number }[]).map((i) => i.qty));
  expect(await qty()).toEqual([5, 5, 5]);
  await button(page, 'Ajouter au stock').tap();
  await expect(ask).toHaveCount(0);
  await expect.poll(qty).toEqual([65, 5, 5]);
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  await expect.poll(qty).toEqual([5, 5, 5]);
});
