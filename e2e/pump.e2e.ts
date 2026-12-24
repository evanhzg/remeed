import { button, expect, field, test } from './fixtures';

// 14:00 in Paris. The entries are what the CareLink function writes; signed out, they are seeded.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-12T13:00:00Z') });
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-diabetes')) return;
    const pump = (id: string, at: string, patch: object) => ({ id, at: `2027-01-12T${at}:00.000Z`, source: 'pump', ...patch });
    const entries = [
      pump('a', '12:55', { kind: 'insulin', insulin: 'basal', value: 12.1, auto: true }),
      pump('b', '12:50', { kind: 'insulin', insulin: 'rapid', value: 3.4, auto: true }),
      pump('c', '12:40', { kind: 'insulin', insulin: 'rapid', value: 4.5 }),
      pump('d', '12:40', { kind: 'carbs', value: 45 }),
    ];
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries }, version: 0 }));
  });
});

test('pump entries are marked, and what the pump did on its own is summed in one line', async ({ page }) => {
  await page.goto('./');
  // The newer auto-correction is not "the last rapid dose".
  await expect(page.getByText('4,5 U', { exact: true })).toBeVisible();
  await expect(page.getByText('Rapide 7,9 U · Basale 12,1 U · 45 g')).toBeVisible();

  await page.goto('follow?view=journal');
  await expect(page.getByText('SmartGuard : 3,4 U auto · basale 12,1 U')).toBeVisible();
  await expect(page.getByRole('button', { name: /13:40.*Pompe.*4,5 U$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /3,4 U$/ })).toHaveCount(0);
});

test('typing a dose or carbs the pump already logged says so, and still saves', async ({ page }) => {
  await page.goto('log?insulin=rapid');
  await expect(page.getByText(/Déjà importé/)).toHaveCount(0);
  await field(page, 'Insuline (U)').fill('4');
  await button(page, 'Repas').tap();
  await field(page, 'Glucides (g)').fill('45');
  // 20 minutes ago by the pump, now by the form: too far apart.
  await expect(page.getByText(/Déjà importé/)).toHaveCount(0);
  await button(page, '−30 min').tap();
  await expect(page.getByText('Déjà importé de la pompe : 4,5 U à 13:40')).toBeVisible();
  await expect(page.getByText('Déjà importé de la pompe : 45 g à 13:40')).toBeVisible();
  await expect(button(page, 'Enregistrer')).toBeEnabled();
});

test('a new sensor says it is warming up until its first reading', async ({ page }) => {
  await page.addInitScript(() => {
    const status = { status: 'connected', lastFetch: '2027-01-12T12:55:00.000Z', warmupSince: '2027-01-12T11:50:00.000Z', sensorHoursLeft: 168 };
    if (!localStorage.getItem('remeed-cgm')) localStorage.setItem('remeed-cgm', JSON.stringify({ state: { cursor: null, readings: [], status }, version: 0 }));
  });
  await page.goto('./');
  await expect(page.getByTestId('warmup')).toContainText('Capteur en mise en route');
  await expect(page.getByTestId('warmup')).toContainText('Depuis 12:50. Premières mesures vers 14:50.');
  // The first reading takes its place.
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('remeed-cgm')!);
    saved.state.readings = [{ id: 'cl-1', at: '2027-01-12T12:58:00.000Z', value: 120 }];
    localStorage.setItem('remeed-cgm', JSON.stringify(saved));
  });
  await page.reload();
  await expect(page.getByTestId('last-glucose')).toHaveText('120');
  await expect(page.getByTestId('warmup')).toHaveCount(0);
});

test('the pump shows as icons under the curve; a tap says what each one is', async ({ page }) => {
  await page.addInitScript(() => {
    const status = { status: 'connected', lastFetch: '2027-01-12T12:55:00.000Z', lastReading: '2027-01-12T12:55:00.000Z', reservoirUnits: 142.4, pumpBatteryPercent: 22, sensorHoursLeft: 52, activeInsulin: 1.84 };
    const readings = [{ id: 'cl-1', at: '2027-01-12T12:55:00.000Z', value: 120 }];
    localStorage.setItem('remeed-cgm', JSON.stringify({ state: { cursor: null, readings, status }, version: 0 }));
  });
  await page.goto('./');
  const strip = page.getByTestId('pump-strip');
  for (const name of ['Réservoir : 142 U', 'Batterie pompe : 22 %', 'Capteur : encore 2 j 4 h', 'Insuline active : 1,8 U']) await expect(strip.getByRole('button', { name })).toBeVisible();
  await strip.getByRole('button', { name: /^Batterie/ }).tap();
  await expect(strip.getByText('Batterie pompe : 22 %')).toBeVisible();
});

test('pens or a pump can be chosen, and the long-acting insulin is named after it', async ({ page }) => {
  await page.goto('diabetes-settings');
  // Read from the pump entries.
  await expect(button(page, 'Pompe')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Stylos').tap();
  await expect(field(page, 'Insuline lente')).toBeVisible();
  await button(page, 'Enregistrer').tap();
  await page.goto('./');
  await expect(page.getByText("Lente aujourd'hui")).toBeVisible();
});

test("with a pump, basal isn't typed in the log; parts of the panel can be hidden", async ({ page }) => {
  await page.goto('diabetes-settings');
  const parts = page.getByTestId('glucose-parts');
  await expect(parts.getByRole('button', { name: 'Basale dans le journal' })).toHaveAttribute('aria-pressed', 'false');
  await expect(parts.getByRole('button', { name: 'Basale du jour' })).toHaveAttribute('aria-pressed', 'true');
  await parts.getByRole('button', { name: 'Totaux du jour' }).tap();
  await parts.getByRole('button', { name: 'Basale du jour' }).tap();
  await button(page, 'Enregistrer').tap();
  await page.goto('./');
  await expect(page.getByTestId('glucose-panel')).toBeVisible();
  await expect(page.getByText("Basale aujourd'hui")).toHaveCount(0);
  await expect(page.getByText('Total du jour')).toHaveCount(0);
});
