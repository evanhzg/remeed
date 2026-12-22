import { button, expect, test } from './fixtures';

test('a glucose figure, tapped, says what it means, the usual goal and its source', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    const readings = [];
    for (let i = 0; i < 14 * 288; i++) readings.push({ at: new Date(Date.now() - i * 300_000).toISOString(), value: 100 + ((i * 37) % 140) });
    const entries = readings.map((r, i) => ({ id: `cl-${i}`, at: r.at, kind: 'glucose', value: r.value }));
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries }, version: 0 }));
  });
  await page.goto('glucose-report');
  await button(page, 'Ce que veut dire : GMI (HbA1c estimée)').tap();
  const sheet = page.getByTestId('explain');
  await expect(sheet).toContainText('3,31 + 0,02392');
  await expect(sheet).toContainText('Bergenstal');
  await expect(button(page, 'Lire la source')).toBeVisible();
  await button(page, 'Fermer').last().tap();
  await expect(sheet).toHaveCount(0);
  await button(page, 'Ce que veut dire : Temps dans les plages').tap();
  await expect(sheet).toContainText('plus de 70 % dans la cible');
  await expect(sheet).toContainText('International Consensus on Time in Range');
});
