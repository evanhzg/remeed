import { button, expect, field, tab, test } from './fixtures';

// What the persona testers found: reminders that silently never ring without an
// account, a first launch lost to a slow font, rows deaf to the Enter key.

test.describe('without an account, nothing rings, and it is said', () => {
  test.use({ guest: true });
  test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-12T09:00:00Z') }));

  test('on the reminder form, then on Plan with a way to the calendar', async ({ page }) => {
    await page.goto('plan');
    await button(page, 'Ajouter un rappel').last().tap();
    await expect(page.getByTestId('no-ring')).toContainText('Sans compte, ce rappel ne sonnera pas');
    await field(page, 'Titre').fill('Metformine 500 mg');
    await button(page, 'Répéter').tap();
    await field(page, 'Heure').fill('20:00');
    await expect(page.getByTestId('no-ring')).toHaveCount(1);
    await button(page, 'Enregistrer').tap();
    // Plan's own card, by its words: the form closing over it may still carry its one for an instant.
    const card = page.getByTestId('no-ring').filter({ hasText: 'Sans compte, vos rappels ne sonneront pas' });
    await expect(card).toBeVisible();
    const file = page.waitForEvent('download');
    await card.getByRole('button', { name: "Ajouter au calendrier" }).tap();
    expect((await file).suggestedFilename()).toMatch(/\.ics$/);
    await card.getByRole('button', { name: 'Se connecter' }).tap();
    await expect(page).toHaveURL(/\/settings\/account$/);
  });

  test('after creating intake reminders from a medicine, and after booking a prescription', async ({ page }) => {
    await page.addInitScript(() => {
      if (localStorage.getItem('remeed-v1')) return;
      const item = { id: 'm', name: 'Doliprane', icon: 'cube', unit: 'comprimés', qty: 20, minQty: 5, leadDays: 7, createdAt: 1, type: 'medication', details: { dose: 1, doseUnit: 'comprimé', times: ['08:00'] } };
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [item], moves: [] }, version: 2 }));
      const rx = { id: 'r', name: 'Ordonnance', from: '2027-01-12', every: 28, fills: 1, done: 0, items: [] };
      localStorage.setItem('remeed-prescriptions', JSON.stringify({ state: { list: [rx] }, version: 0 }));
    });
    await page.goto('item/m');
    await button(page, 'Détails').tap();
    await button(page, 'Créer les rappels de prise').tap();
    await expect(page.getByTestId('no-ring')).toContainText('vos rappels ne sonneront pas');
    await expect(page.getByTestId('no-ring').getByRole('button', { name: 'Ajouter au calendrier' })).toBeVisible();

    await page.goto('prescriptions');
    await expect(page.getByTestId('rx-card')).toBeVisible();
    await expect(page.getByTestId('no-ring')).toHaveCount(0);
    await button(page, 'Me rappeler de prendre rendez-vous').tap();
    const booked = page.getByTestId('rx-card').getByTestId('no-ring');
    await expect(booked).toContainText('ne sonnera pas');
    await expect(booked).not.toContainText('une fois enregistré');
    await expect(booked.getByRole('button', { name: 'Ajouter au calendrier' })).toBeVisible();
  });

  test('after turning on the evening check-in in Settings', async ({ page }) => {
    await page.goto('settings/care');
    await page.getByTestId('measures').getByRole('button').first().tap();
    await expect(page.getByTestId('no-ring')).toHaveCount(0);
    await button(page, /rappel/i).tap();
    const card = page.getByTestId('care-settings').getByTestId('no-ring');
    await expect(card).toContainText('ne sonnera pas');
    await expect(card.getByRole('button', { name: 'Ajouter au calendrier' })).toBeVisible();
  });

  test('an appointment still to be booked offers no empty calendar', async ({ page }) => {
    await page.goto('reminder?kind=appointment');
    await button(page, 'Psychiatre').tap();
    await button(page, 'Enregistrer').tap();
    await page.goto('plan');
    await expect(page.getByTestId('no-ring')).toContainText('vos rappels ne sonneront pas');
    await expect(page.getByTestId('no-ring').getByRole('button', { name: 'Ajouter au calendrier' })).toHaveCount(0);
  });

  test('a sick day offers its checks to the calendar, and the due screen says it once', async ({ page }) => {
    await page.addInitScript(() => {
      if (localStorage.getItem('remeed-reminders')) return;
      const r = { id: 'd', kind: 'custom', title: 'Metformine', time: '09:00', everyDays: 1, nextDue: '2027-01-12', enabled: true };
      localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: [r], dismissed: [] }, version: 0 }));
    });
    await page.goto('due?id=d');
    await expect(page.getByTestId('no-ring')).toHaveCount(1);
    await expect(page.getByText('Les notifications sont coupées')).toHaveCount(0);
    await page.goto('sick');
    await button(page, 'Je suis malade : commencer').tap();
    const card = page.getByTestId('no-ring');
    await expect(card).toContainText('vos rappels ne sonneront pas');
    await expect(card.getByRole('button', { name: 'Ajouter au calendrier' })).toBeVisible();
  });

  test('on an appointment', async ({ page }) => {
    await page.goto('reminder?kind=appointment');
    await expect(page.getByTestId('no-ring')).toContainText('ne sonnera pas');
  });

  test('on a goal step, instead of promising a 9:00 notification', async ({ page }) => {
    await page.goto('plan');
    await button(page, 'Objectifs').tap();
    await button(page, 'Nouvel objectif').tap();
    await field(page, 'Titre').fill('Marcher');
    await button(page, 'Créer').tap();
    await field(page, 'Étapes, une par ligne').fill('Chaussures');
    await button(page, 'Ajouter (1)').tap();
    await button(page, 'Détails de Chaussures').tap();
    const sheet = page.getByTestId('step-sheet');
    await sheet.getByLabel('Pour le', { exact: true }).fill('2027-01-14');
    await expect(sheet).not.toContainText('Une notification à 9:00');
    await sheet.getByRole('switch', { name: 'Me le rappeler' }).tap();
    // Read out as it appears, and the line under the switch stays.
    await expect(sheet.getByRole('status').getByTestId('no-ring')).toContainText('pour être prévenu');
    await expect(sheet).toContainText('Sans compte, ce rappel ne sonnera pas');
  });
});

test('signed in: no such warning', async ({ page }) => {
  await page.goto('reminder');
  await expect(field(page, 'Titre')).toBeVisible();
  await expect(page.getByTestId('no-ring')).toHaveCount(0);
});

test.describe('Enter opens a row, like any link', () => {
  test.beforeEach(({ page }) =>
    page.addInitScript(() => {
      if (localStorage.getItem('remeed-v1')) return;
      const item = { id: 'g', name: 'Glucagon', icon: 'cube', unit: 'pcs', qty: 2, minQty: 1, leadDays: 7, createdAt: 1, type: 'other' };
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [item], moves: [] }, version: 2 }));
    }),
  );

  test('a stock card', async ({ page }) => {
    await page.goto('stock');
    await page.getByTestId('item-card').getByRole('link').focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/item\/g$/);
  });

  test('Settings rows', async ({ page }) => {
    for (const [name, url] of [[/^Diabète/, /diabetes-settings|\/settings\//], [/^Sources/, /\/sources$/]] as const) {
      await page.goto('settings');
      await page.getByTestId('settings-menu').getByRole('link', { name }).focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(url);
    }
  });
});

test('a first launch whose fonts never come still opens, in the system font', async ({ page }) => {
  test.slow();
  const held: (() => Promise<void>)[] = [];
  await page.route(/\.woff2($|\?)/, (route) => void held.push(() => route.continue()));
  await page.goto('plan');
  await expect(tab(page, 'Stock')).toBeVisible({ timeout: 30_000 });
  // Past the 12 s after which the font loader gives up and used to take the app down with it.
  await page.waitForTimeout(13_000);
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Plan' })).toHaveCSS('font-family', /system-ui/);
  expect(held.length).toBeGreaterThan(0);
  await Promise.all(held.map((go) => go()));
  await page.waitForFunction(() => document.fonts.check('16px Inter_400Regular'));
});

test('an icon font that failed is asked for again when the network comes back', async ({ page }) => {
  // The browser logs each refused file: that is the point here, so no guard on the console for them.
  await page.route(/\.woff2($|\?)/, (route) => route.fulfill({ status: 200, contentType: 'font/woff2', body: 'not a font' }));
  await page.goto('plan');
  const status = () => page.evaluate(() => document.fonts.load('16px ionicons').then((faces) => (faces.length ? 'loaded' : 'none'), () => 'error'));
  await expect.poll(status, { timeout: 30_000 }).toBe('error');
  await page.unroute(/\.woff2($|\?)/);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(status, { timeout: 30_000 }).toBe('loaded');
});
