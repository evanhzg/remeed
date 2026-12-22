import { expect, test } from './fixtures';

test('where the data comes from: the sensor and how fresh, what was typed, what stays here', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    localStorage.setItem('remeed-cgm', JSON.stringify({ state: { cursor: null, readings: [{ id: 'cl-1', at: ago(50), value: 120 }], status: { status: 'connected', provider: 'dexcom', lastFetch: ago(2), lastReading: ago(50) } }, version: 0 }));
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: [{ id: 'a', at: ago(90), kind: 'glucose', value: 140 }, { id: 'b', at: ago(80), kind: 'insulin', value: 4, source: 'pump' }, { id: 'c', at: ago(70), kind: 'carbs', value: 50 }] }, version: 0 }));
  });
  await page.goto('settings');
  await page.getByRole('link', { name: /Sources des données, Mis à jour il y a 2 min/ }).tap();
  await expect(page).toHaveURL(/\/sources$/);
  const sensor = page.getByTestId('source-sensor');
  await expect(sensor).toContainText('Depuis Dexcom');
  await expect(sensor).toContainText('Dernière demande : il y a 2 min');
  await expect(sensor).toContainText('Mesure la plus récente : il y a 50 min');
  await expect(page.getByTestId('source-late')).toContainText('Pas de nouvelle mesure depuis il y a 50 min');
  await expect(page.getByTestId('source-account')).toContainText('Pas connecté·e');
  const typed = page.getByTestId('source-typed');
  await expect(typed).toContainText('Glycémie : 1 saisies, 1 du capteur');
  await expect(typed).toContainText('Insuline : 0 saisies, 1 de la pompe');
  await expect(typed).toContainText('Dernière saisie : il y a 1 h');
  await expect(page.getByTestId('source-device')).toContainText("Photos d'ordonnances : 0");
});
