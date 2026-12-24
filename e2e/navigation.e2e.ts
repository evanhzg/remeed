import { button, expect, field, tab, test } from './fixtures';


/**
 * A pill of the quick-add fan, once it has sprung into place: each one waits its turn
 * invisible, below its place, and a tap aimed there lands on what is behind.
 */
async function pick(page: import('@playwright/test').Page, name: string) {
  const pill = page.getByTestId('quick-add').getByRole('button', { name, exact: true });
  await expect(async () => {
    const a = await pill.boundingBox();
    await page.waitForTimeout(120);
    const b = await pill.boundingBox();
    expect(a && b && a.y === b.y && a.x === b.x).toBe(true);
  }).toPass();
  await pill.tap();
}

test('the tab bar marks the open tab and Plan replaces Rappels', async ({ page }) => {
  await page.goto('./');
  await expect(tab(page, "Aujourd'hui")).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Plan').tap();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(tab(page, 'Plan')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, "Aujourd'hui")).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByRole('tab', { name: 'Rappels' })).toHaveCount(0);
});

test('quick add opens a sheet whose actions land on the right form', async ({ page }) => {
  await page.goto('stock');
  const sheet = page.getByTestId('quick-add');

  await button(page, 'Ajout rapide').tap();
  for (const name of ['Glycémie', 'Insuline', 'Repas · glucides', 'Rappel', 'Article de stock', 'Élément de liste']) {
    await expect(sheet.getByRole('button', { name, exact: true })).toBeVisible();
  }
  // The rarer ones wait behind "Plus".
  for (const name of ['Rendez-vous', 'Pack', 'Objectif']) await expect(sheet.getByRole('button', { name, exact: true })).toHaveCount(0);
  // The tab bar stays in view while it is open.
  await expect(tab(page, 'Plan')).toBeVisible();
  // Tapping away closes it without going anywhere.
  await page.mouse.click(195, 60);
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/stock$/);

  // The + again closes it too.
  await button(page, 'Ajout rapide').tap();
  await expect(sheet).toBeVisible();
  await button(page, 'Ajout rapide').tap();
  await expect(sheet).toHaveCount(0);

  // A meal opens on the carbs, without the keyboard over them.
  await button(page, 'Ajout rapide').tap();
  await pick(page, 'Repas · glucides');
  await expect(page).toHaveURL(/\/log\?focus=carbs$/);
  await expect(field(page, 'Glucides (g)')).toBeVisible();
  await expect(field(page, 'Glucides (g)')).not.toBeFocused();
  await expect(field(page, 'Insuline (U)')).toHaveCount(0);
  // The sheet has its own "Fermer" until it is gone.
  await expect(sheet).toHaveCount(0);
  await expect(button(page, 'Fermer')).toHaveCount(1);
  await button(page, 'Fermer').tap();
  await expect(page).toHaveURL(/\/stock$/);

  // An appointment opens the appointment form.
  await button(page, 'Ajout rapide').tap();
  await pick(page, "Plus d'ajouts");
  await pick(page, 'Rendez-vous');
  await expect(page.getByRole('heading', { name: 'Ajouter un rendez-vous' })).toBeVisible();
});

test('the header keeps its shade while quick add is open, to match the status bar of the phone', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('screen-header')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const strip = () => page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 60 }, animations: 'disabled' });
  const before = await strip();
  await button(page, 'Ajout rapide').tap();
  await expect(page.getByTestId('quick-add')).toBeVisible();
  await page.waitForTimeout(600);
  const after = await strip();
  // Average change per colour channel (0-255): text may be smoothed a little differently, the shade may not move.
  const shade = await page.evaluate(
    async (shots) => {
      const [a, b] = await Promise.all(
        shots.map(async (src) => {
          // Not fetch: the page's policy only lets it talk to its server.
          const img = new Image();
          img.src = `data:image/png;base64,${src}`;
          await img.decode();
          const g = new OffscreenCanvas(img.width, img.height).getContext('2d')!;
          g.drawImage(img, 0, 0);
          return g.getImageData(0, 0, img.width, img.height).data;
        }),
      );
      let sum = 0;
      for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
      return sum / a.length;
    },
    [before.toString('base64'), after.toString('base64')],
  );
  expect(shade).toBeLessThan(0.5);
});

test('the basal deep link of notifications still opens on the units', async ({ page }) => {
  await page.goto('log?insulin=basal');
  await expect(field(page, 'Insuline (U)')).toBeVisible();
  await expect(button(page, 'Lente')).toHaveAttribute('aria-pressed', 'true');
});

test('the header reaches the settings', async ({ page }) => {
  await page.goto('follow');
  await button(page, 'Réglages').tap();
  await expect(page.getByRole('heading', { name: 'Réglages' })).toBeVisible();
  await button(page, 'Retour').tap();
  await expect(page.getByRole('heading', { name: 'Suivi' })).toBeVisible();
});

test('a gear opens the settings, which keep the tab bar', async ({ page }) => {
  await page.goto('stock');
  await expect(button(page, 'Réglages')).toHaveText(/./);
  await button(page, 'Réglages').tap();
  await expect(tab(page, 'Stock')).toBeVisible();
  await expect(tab(page, 'Stock')).toHaveAttribute('aria-selected', 'true');

  // The header stays put while the page scrolls.
  const back = button(page, 'Retour');
  const before = await back.boundingBox();
  await page.getByTestId('settings-about').scrollIntoViewIfNeeded();
  expect((await back.boundingBox())?.y).toBe(before?.y);

  // A tab closes the pushed screen.
  await tab(page, 'Plan').tap();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole('heading', { name: 'Réglages' })).toHaveCount(0);
});

test('an item screen keeps the tab bar on Stock; modals cover it', async ({ page }) => {
  await page.goto('add');
  await expect(page.getByRole('tab')).toHaveCount(0);
  await page.getByRole('button', { name: /Capteur CGM/ }).tap();
  await button(page, 'Dexcom G7').tap();
  await button(page, 'Enregistrer').tap();
  await expect(page).toHaveURL(/\/item\//);
  await expect(tab(page, 'Stock')).toBeVisible();
  await expect(tab(page, 'Stock')).toHaveAttribute('aria-selected', 'true');
});

for (const [from, to] of [
  ['item/nope', /\/stock$/],
  ['goals/nope', /\/plan\?tab=goals$/],
  ['diabetes-settings', /\/follow$/],
  ['settings', /:\d+\/?$/],
] as const) {
  test(`back from a deep link to ${from} goes to its tab`, async ({ page }) => {
    await page.goto(from);
    await button(page, 'Retour').tap();
    await expect(page).toHaveURL(to);
  });
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`the tab pill follows the open tab (motion: ${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('./');
    for (const name of ['Suivi', 'Stock']) {
      await tab(page, name).tap();
      await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
      // Centred under the tab once the spring settles.
      await expect
        .poll(async () => {
          const [pill, at] = [await page.getByTestId('tab-pill').boundingBox(), await tab(page, name).boundingBox()];
          return Math.abs(pill!.x + pill!.width / 2 - (at!.x + at!.width / 2));
        })
        .toBeLessThan(2);
    }
  });
}
