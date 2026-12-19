import { button, expect, test } from './fixtures';

test('fill in the card: only what was chosen is on it; kept, with its QR code and picture', async ({ page }, info) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shared?: string };
    navigator.canShare = () => true;
    navigator.share = async (d) => void (w.shared = `${d!.files![0].name} ${d!.files![0].type} ${d!.files![0].size > 10_000}`);
    if (localStorage.getItem('remeed-v1')) return;
    const item = (id: string, name: string) => ({ id, name, icon: 'cube', unit: 'pcs', qty: 9, minQty: 1, leadDays: 2, createdAt: 1, type: 'medication', details: { dose: 1, doseUnit: 'gélule' } });
    localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: [item('a', 'Vitamine D'), item('b', 'Autre traitement')], moves: [] }, version: 2 }));
    localStorage.setItem('remeed-care', JSON.stringify({ state: { care: { conditions: ['diabetes', 'anxiety'], measures: [], custom: [] }, tracks: [] }, version: 0 }));
  });
  await page.goto('settings');
  await page.getByRole('link', { name: 'Carte d’urgence, À remplir' }).tap();
  await button(page, 'Remplir ma carte').tap();
  await page.getByLabel('Nom', { exact: true }).first().fill('Camille Exemple');
  await button(page, '+ Diabète').tap();
  await page.getByTestId('emergency-meds').getByRole('button', { name: 'Vitamine D' }).tap();
  await page.getByLabel('Allergies').fill('Noix');
  await page.getByLabel('Téléphone').fill('01 02 03 04 05');
  await button(page, 'Enregistrer').tap();

  const card = page.getByTestId('emergency-card');
  await expect(card).toContainText('Camille Exemple');
  await expect(card).toContainText('Vitamine D : 1 gélule');
  await expect(card).toContainText('Noix');
  await expect(card).not.toContainText('Anxiété');
  await expect(card).not.toContainText('Autre traitement');
  await expect(page.getByTestId('qr')).toBeVisible();
  await page.reload();
  await expect(card).toContainText('Camille Exemple');
  await expect(button(page, 'Appeler 01 02 03 04 05')).toBeVisible();

  if (info.project.name === 'iphone') {
    await button(page, 'Image pour l’écran verrouillé').tap();
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared?: string }).shared)).toBe('carte-urgence.png image/png true');
  } else {
    const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Image pour l’écran verrouillé').tap()]);
    expect(file.suggestedFilename()).toBe('carte-urgence.png');
  }
  await page.goto('settings');
  await expect(page.getByRole('link', { name: 'Carte d’urgence, Remplie' })).toBeVisible();
});
