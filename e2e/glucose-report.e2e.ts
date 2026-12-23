import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

/** Made-up sensor readings: a smooth day that goes up after meals, a little different each day. */
const seed = (page: Page, days: number) =>
  page.addInitScript((n) => {
    const now = Date.now();
    const readings = [];
    for (let at = now - n * 86_400_000 + 300_000; at <= now; at += 300_000) {
      const d = new Date(at);
      const h = d.getHours() + d.getMinutes() / 60;
      const bump = (c: number, a: number) => a * Math.exp(-((h - c) ** 2) / 2);
      const day = Math.floor(at / 86_400_000) % 5;
      readings.push({ id: `cl-${at}`, at: d.toISOString(), value: Math.round(105 + day * 9 + bump(9, 70) + bump(13.5, 50) + bump(20.5, 95) - bump(4, 30 + day * 4)) });
    }
    localStorage.setItem('remeed-cgm', JSON.stringify({ state: { cursor: null, readings, status: null }, version: 0 }));
  }, days);

test.beforeEach(({ page }) => page.clock.install({ time: new Date('2027-01-28T20:00:00Z') }));

test('the report shows figures, ranges and the curve, and gives a PDF', async ({ page }, info) => {
  await seed(page, 29);
  // The share sheet of an iPhone, or the download elsewhere: the same file either way.
  await page.addInitScript(() => {
    const w = window as unknown as { shared?: string; sharedName?: string };
    navigator.canShare = () => true;
    navigator.share = async (d) => {
      const f = d!.files![0];
      w.sharedName = `${f.name} ${f.type}`;
      w.shared = Array.from(new Uint8Array(await f.arrayBuffer()), (c) => String.fromCharCode(c)).join('');
    };
  });
  await page.goto('follow?view=tools');
  await button(page, 'Bilan glycémique (PDF)').tap();
  await expect(page).toHaveURL(/glucose-report$/);
  await expect(page.getByTestId('agp-figures')).toContainText('Glycémie moyenne');
  await expect(page.getByTestId('agp-figures')).toContainText('Données du capteur');
  await expect(page.getByTestId('agp-ranges')).toContainText('70 – 180');
  await expect(page.getByTestId('agp-chart')).toBeVisible();
  await expect(page.getByTestId('agp-partial')).toHaveCount(0);
  await button(page, '30 jours').tap();
  await expect(page.getByText('Du 30 décembre 2026 au 28 janvier 2027')).toBeVisible();
  await page.getByLabel('Nom sur le bilan (facultatif)').fill('Camille Exemple');

  let pdf: string;
  if (info.project.name === 'iphone') {
    await button(page, 'Obtenir le PDF').tap();
    await expect.poll(() => page.evaluate(() => (window as unknown as { sharedName?: string }).sharedName)).toBe('bilan-glycemique-2027-01-28.pdf application/pdf');
    pdf = await page.evaluate(() => (window as unknown as { shared: string }).shared);
  } else {
    const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Obtenir le PDF').tap()]);
    expect(file.suggestedFilename()).toBe('bilan-glycemique-2027-01-28.pdf');
    pdf = (await readFile(await file.path())).toString('latin1');
  }
  expect(pdf.startsWith('%PDF-1.4')).toBe(true);
  expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
  expect(pdf).toContain('(Camille Exemple)');
  expect(pdf).toContain('(Bilan glycémique)');
});

test('little data says so; none says what is needed', async ({ page }) => {
  await page.goto('glucose-report');
  await expect(page.getByText('Aucune mesure sur cette période')).toBeVisible();
  await seed(page, 1);
  await page.reload();
  await expect(page.getByTestId('agp-partial')).toContainText('Données partielles');
  await expect(page.getByText('La courbe demande des mesures du capteur sur au moins 3 jours.')).toBeVisible();
});
