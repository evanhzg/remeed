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
  await page.getByTestId('rx-fills').getByRole('button', { name: /une de moins$/ }).tap();
  await button(page, 'Enregistrer').tap();

  const card = page.getByTestId('rx-card');
  await expect(card).toContainText("Délivrance 1 sur 5 · aujourd’hui");
  await expect(page.getByTestId('rx-trip')).toContainText("aujourd’hui");
  await button(page, "Récupérée aujourd’hui").tap();
  await expect(card).toContainText('Délivrance 2 sur 5 · dès le mardi 9 février');
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  await expect(card).toContainText('Délivrance 1 sur 5');
  await button(page, "Récupérée aujourd’hui").tap();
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
  await button(page, "Voir l’ordonnance").tap();
  await expect(page.getByTestId('photo-full')).toBeVisible();
  await page.getByTestId('photo-full').click();
  await expect(page.getByTestId('photo-full')).toHaveCount(0);
  // Kept after a reload, never sent, never in the app's own storage.
  await page.reload();
  await expect(button(page, "Voir l’ordonnance")).toBeVisible();
  expect(sent).toEqual([]);
  expect(await page.evaluate(() => Object.values(localStorage).some((v) => v.includes('/9j/')))).toBe(false);
  // Removed with the photo button, then gone from the card.
  await page.goto('prescription?id=rx-1');
  await button(page, 'Retirer la photo').tap();
  await button(page, 'Enregistrer').tap();
  await expect(page).toHaveURL(/\/prescriptions$/);
  await expect(button(page, "Voir l’ordonnance")).toHaveCount(0);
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
  await button(page, "Récupérée aujourd’hui").tap();
  const ask = page.getByTestId('rx-boxes');
  await expect(ask).toContainText('2 boîtes (60)');
  await expect(ask).toContainText('1 boîte (30)');
  await expect(ask).toContainText('Coton');
  await ask.getByRole('button', { name: /^Bandelettes\s: .*moins/i }).tap();
  const qty = () => page.evaluate(() => (JSON.parse(localStorage.getItem('remeed-v1')!).state.items as { qty: number }[]).map((i) => i.qty));
  expect(await qty()).toEqual([5, 5, 5]);
  await button(page, 'Ajouter au stock').tap();
  await expect(ask).toHaveCount(0);
  await expect.poll(qty).toEqual([65, 5, 5]);
  await page.getByTestId('undo-toast').getByRole('button', { name: 'Annuler' }).tap();
  await expect.poll(qty).toEqual([5, 5, 5]);
});

// R030 (B10-10): a prescription of January 2025 with 1 of 6 fills done, two years on.
test('a lapsed prescription is said so, and offers no pick-up', async ({ page }) => {
  await page.addInitScript((v) => localStorage.setItem('remeed-prescriptions', v), seed([rx('Ancienne', { from: '2025-01-10', done: 1, last: '2025-01-10' })]));
  await page.goto('prescriptions');
  const card = page.getByTestId('rx-card');
  await expect(card).toContainText('Plus valable depuis le 10 janvier 2026');
  await expect(page.getByTestId('rx-trip')).toHaveCount(0);
  await expect(button(page, "Récupérée aujourd’hui")).toHaveCount(0);
});

test('one that ends soon is said on Today, and the date can be changed', async ({ page }) => {
  await page.addInitScript((v) => localStorage.getItem('remeed-prescriptions') ?? localStorage.setItem('remeed-prescriptions', v), seed([rx('Asthme', { from: '2027-03-01', until: '2027-02-01' }), rx('Peau', { id: 'p', from: '2027-01-12', until: '2027-02-01' })]));
  await page.goto('');
  await expect(page.getByTestId('pharmacy-trip')).toContainText("Peau : Valable jusqu’au 1 février 2027 : prenez rendez-vous avant.");
  await page.goto('prescription?id=p');
  await page.getByLabel("Valable jusqu’au").fill('2027-12-31');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('rx-card').filter({ hasText: 'Peau' })).toContainText("valable jusqu’au 31 décembre 2027");
});

// R060 (B2-12): no box size on the medicine.
test('a pick-up of a medicine with no box size asks how many, and adds them', async ({ page }) => {
  await page.addInitScript((v) => localStorage.setItem('remeed-prescriptions', v), seed([rx('TDAH', { items: ['m'] })]));
  await page.goto('prescriptions');
  await button(page, "Récupérée aujourd’hui").tap();
  const ask = page.getByTestId('rx-boxes');
  await expect(button(page, 'Ajouter au stock')).toBeDisabled();
  await ask.getByLabel('Ventoline : quantité reçue (pcs)').fill('28');
  await button(page, 'Ajouter au stock').tap();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-v1')!).state.items[0].qty)).toBe(68);
});

// R076 (B2-11, B10-12): one record, reached from the medicine and from Stock.
test('the medicine and Stock lead to the prescription, which gives the medicine its end date', async ({ page }) => {
  test.slow(); // several full page loads
  await page.goto('stock');
  await button(page, 'Vos ordonnances').tap();
  await expect(page).toHaveURL(/prescriptions$/);
  await page.goto('item/m');
  await button(page, "Ajouter l’ordonnance").tap();
  await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Ventoline');
  await expect(page.getByTestId('rx-items').getByRole('button', { name: 'Ventoline' })).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Enregistrer').tap();
  await expect(page).not.toHaveURL(/prescription\?/);
  await page.goto('item/m');
  await expect(page.getByTestId('item-rx')).toContainText("Délivrance 1 sur 6 · aujourd’hui");
  await expect(page.getByTestId('item-rx')).toContainText("Fin d’ordonnance le 29 juin 2027, à la dernière délivrance (valable jusqu’au 12 janvier 2028).");
  // Six times 28 days from today.
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-v1')!).state.items[0].details?.recordEnd)).toBe('2027-06-29');
  await button(page, 'Détails').tap();
  await expect(page.getByLabel("Fin d’ordonnance")).toHaveCount(0);
});

// R097 (B10-11): notice ahead, and what to take to the pharmacy.
test('a notice of 14 days shows the trip early, with what to ask for and bring', async ({ page }) => {
  await page.addInitScript((v) => localStorage.getItem('remeed-prescriptions') ?? localStorage.setItem('remeed-prescriptions', v), seed([rx('Asthme', { from: '2027-01-22', items: ['m'] })]));
  await page.goto('');
  await expect(page.getByTestId('pharmacy-trip')).toHaveCount(0);
  await page.goto('prescription?id=Asthme');
  await button(page, '14 jours avant').tap();
  await button(page, 'Enregistrer').tap();
  await expect(page).toHaveURL(/prescriptions$/);
  await button(page, 'Préparer le passage').tap();
  const prep = page.getByTestId('rx-prepare');
  await expect(prep).toContainText('Ventoline');
  await expect(prep).toContainText("L’ordonnance : Asthme");
  await expect(prep).toContainText('Carte Vitale');
  await button(page, 'Ajouter à ma liste Pharmacie').tap();
  await expect(button(page, 'Ouvrir la liste')).toBeVisible();
  await page.goto('');
  await expect(page.getByTestId('pharmacy-trip')).toContainText('dès le vendredi 22 janvier');
});

// Review of #126, F-1: the tester's old pick-up, typed into the form.
test('an old pick-up typed into the form makes a lapsed prescription', async ({ page }) => {
  await page.goto('prescription');
  await page.getByLabel('Nom', { exact: true }).fill('Ancienne');
  await page.getByTestId('rx-done').getByRole('button', { name: /une de plus$/ }).tap();
  await page.getByLabel('Dernière délivrance le').fill('2025-01-10');
  await expect(page.getByLabel("Valable jusqu’au")).toHaveValue('2026-01-10');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('rx-card')).toContainText('Plus valable depuis le 10 janvier 2026');
  await expect(button(page, "Récupérée aujourd’hui")).toHaveCount(0);
});

// F-2: last month's line is ticked off.
test('the boxes go on the new line of the list, not on a ticked one', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-lists')) return;
    const item = { id: 'm', name: 'Ventoline', icon: 'cube', unit: 'pcs', qty: 5, minQty: 1, leadDays: 2, createdAt: 1, type: 'medication', box: { size: 30 } };
    const moves = [{ id: 'mv', itemId: 'm', delta: 90, reason: 'restock', at: 1767000000000, boxes: 3 }];
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [item], moves }, version: 2 }));
    const list = { id: 'ph', name: 'Pharmacie', kind: 'pharmacy', createdAt: 1, updatedAt: 1 };
    const old = { id: 'old', listId: 'ph', itemId: 'm', text: 'Ventoline', qty: 2, unit: 'boîtes', done: true, doneAt: 1, createdAt: 1, updatedAt: 1, order: 0 };
    localStorage.setItem('remeed-lists', JSON.stringify({ state: { lists: [list], entries: [old] }, version: 0 }));
  });
  await page.addInitScript((v) => localStorage.setItem('remeed-prescriptions', v), seed([rx('Asthme', { items: ['m'] })]));
  await page.goto('prescriptions');
  await button(page, 'Préparer le passage').tap();
  await button(page, 'Ajouter à ma liste Pharmacie').tap();
  const entries = () => page.evaluate(() => (JSON.parse(localStorage.getItem('remeed-lists')!).state.entries as { done: boolean; qty: number }[]).map((e) => [e.done, e.qty]).sort());
  await expect.poll(entries).toEqual([[false, 3], [true, 2]]);
});

// F-4, F-5, F-6.
test('a typed end date comes back when the record goes, and a past one is not carried into a new record', async ({ page }) => {
  test.slow();
  const details = () => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-v1')!).state.items[0].details);
  await page.addInitScript(() => {
    // Over the one of beforeEach, once.
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    const item = { id: 'm', name: 'Ventoline', icon: 'cube', unit: 'pcs', qty: 40, minQty: 1, leadDays: 2, createdAt: 1, type: 'medication', details: { rxEnd: '2026-12-01' } };
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [item], moves: [] }, version: 2 }));
  });
  await page.goto('item/m');
  await button(page, "Ajouter l’ordonnance").tap();
  await expect(page.getByLabel("Valable jusqu’au")).toHaveValue('2028-01-12');
  await button(page, 'Enregistrer').tap();
  await expect(page).not.toHaveURL(/prescription\?/);
  await expect.poll(details).toEqual({ rxEnd: '2026-12-01', recordEnd: '2027-06-29' });
  await page.goto('prescriptions');
  await button(page, 'Modifier Ventoline').tap();
  await button(page, 'Supprimer cette ordonnance').tap();
  await page.waitForTimeout(CONFIRM_MS);
  await button(page, 'Supprimer cette ordonnance ?').tap();
  await expect.poll(details).toEqual({ rxEnd: '2026-12-01' });
});

test('a medicine with nothing typed still offers the prescriber', async ({ page }) => {
  await page.goto('item/m');
  await button(page, 'Détails').tap();
  await expect(page.getByLabel('Prescripteur')).toBeVisible();
  await expect(page.getByLabel("Fin d’ordonnance")).toHaveCount(0);
});

// F-7.
test('a validity before the first pick-up cannot be saved, and says why', async ({ page }) => {
  await page.goto('prescription');
  await page.getByLabel('Nom', { exact: true }).fill('Asthme');
  await page.getByLabel("Valable jusqu’au").fill('2027-01-01');
  await expect(page.getByRole('alert')).toContainText('précède la première délivrance');
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await page.getByLabel("Valable jusqu’au").fill('2027-12-31');
  await expect(button(page, 'Enregistrer')).toBeEnabled();
});

// Re-review of #126, F-10.
test('a covered medicine says the author of the record, not the one typed on it', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    const item = { id: 'm', name: 'Ventoline', icon: 'cube', unit: 'pcs', qty: 40, minQty: 1, leadDays: 2, createdAt: 1, type: 'medication', details: { prescriber: 'Dr B' } };
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [item], moves: [] }, version: 2 }));
  });
  await page.addInitScript((v) => localStorage.setItem('remeed-prescriptions', v), seed([rx('Asthme', { by: 'Dr A', items: ['m'] })]));
  await page.goto('item/m');
  await expect(page.getByTestId('item-rx')).toContainText('Dr A');
  await expect(page.getByText('Dr B')).toHaveCount(0);
});

// Third review of #126, F-11: the validity a pick-up wrote down follows an edit of the dates.
test('renewing a prescription by editing it, or correcting a date, moves the validity', async ({ page }) => {
  await page.addInitScript((v) => localStorage.getItem('remeed-prescriptions') ?? localStorage.setItem('remeed-prescriptions', v), seed([rx('Asthme', { id: 'rx-1' })]));
  await page.goto('prescriptions');
  await button(page, "Récupérée aujourd’hui").tap();
  await button(page, 'Modifier Asthme').tap();
  const until = page.getByLabel("Valable jusqu’au");
  await expect(until).toHaveValue('2028-01-12');
  // The latest date was mistyped: typed in afterwards, it counts from there.
  await page.getByLabel('Dernière délivrance le').fill('2026-03-01');
  await expect(until).toHaveValue('2027-03-01');
  // Renewed: nothing done yet, a new first date.
  await page.getByTestId('rx-done').getByRole('button', { name: /une de moins$/ }).tap();
  await page.getByLabel('Première délivrance possible dès le').fill('2027-07-10');
  await expect(until).toHaveValue('2028-07-10');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('rx-card')).toContainText("10 juillet 2028");
});
