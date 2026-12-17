import { button, expect, test } from './fixtures';

const seed = (shared: boolean) => {
  if (localStorage.getItem('remeed-goals')) return;
  const step = (id: string, title: string, o: object = {}) => ({ id, goalId: 'g1', title, kind: 'check', createdAt: Number(id.slice(1)), updatedAt: 1, ...o });
  localStorage.setItem('remeed-goals', JSON.stringify({
    state: {
      goals: [{ id: 'g1', title: 'Voyage', accent: 'sage', ...(shared ? { shared: true } : {}), createdAt: 1, updatedAt: 1 }],
      steps: [
        step('s1', 'Billets', { done: true, doneAt: 5, doneBy: 'me' }),
        step('s2', 'Hôtel', { done: true, doneAt: 6, doneBy: 'ana' }),
        step('s3', 'Valise', { done: false }),
        step('s4', 'Cartes', { kind: 'counter', value: 3, target: 4, contrib: { me: 1, ana: 2 } }),
        step('s5', 'Visa', { kind: 'slider', stops: ['À faire', 'Dossier', 'Reçu'], stop: 2, stopBy: ['', 'me', 'ana'] }),
      ],
    },
    version: 1,
  }));
};

test('my colour is picked in Réglages and kept on this device', async ({ page }) => {
  await page.goto('settings/circle');
  const card = page.getByTestId('my-color');
  await expect(card).toContainText('Ma couleur');
  await card.getByRole('radio', { name: 'Argile' }).tap();
  await expect(card.getByRole('radio', { name: 'Argile' })).toBeChecked();
  await page.reload();
  await expect(page.getByTestId('my-color').getByRole('radio', { name: 'Argile' })).toBeChecked();
  await button(page, 'Automatique').tap();
  await expect(page.getByTestId('my-color').getByRole('radio', { name: 'Argile' })).not.toBeChecked();
});

test('a shared goal shows who did what: a legend, and my colour on my part', async ({ page }) => {
  await page.addInitScript(seed, true);
  await page.addInitScript(() => localStorage.setItem('remeed-my-color', JSON.stringify({ state: { color: '#d0704a' }, version: 1 })));
  await page.goto('goals/g1');
  const legend = page.getByTestId('people-legend');
  await expect(legend).toContainText('Moi');
  await expect(legend).toContainText("Quelqu'un");
  // The owner's colour is the one picked.
  await expect(legend.locator('div[aria-hidden="true"]').first()).toHaveCSS('background-color', 'rgb(208, 112, 74)');

  // Acting is credited to me.
  await page.getByRole('checkbox', { name: 'Valise' }).tap();
  await expect(page.getByRole('checkbox', { name: 'Valise' })).toBeChecked();
  const doneBy = await page.evaluate(() => JSON.parse(localStorage.getItem('remeed-goals')!).state.steps.find((s: { id: string }) => s.id === 's3').doneBy);
  expect(doneBy).toBe('me');
});

test('a goal nobody else touched, and not shared, keeps its plain look', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('remeed-goals', JSON.stringify({
      state: { goals: [{ id: 'g1', title: 'Solo', accent: 'sage', createdAt: 1, updatedAt: 1 }], steps: [{ id: 's1', goalId: 'g1', title: 'Un', kind: 'check', done: true, doneBy: 'me', createdAt: 1, updatedAt: 1 }] },
      version: 1,
    }));
  });
  await page.goto('goals/g1');
  await expect(page.getByRole('heading', { name: 'Solo' })).toBeVisible();
  await expect(page.getByTestId('people-legend')).toHaveCount(0);
});
