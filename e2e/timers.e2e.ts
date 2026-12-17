import { button, expect, field, test } from './fixtures';

// Wednesday 16 December 2026, 10:00 in Paris.
const NOW = new Date('2026-12-16T09:00:00Z');

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-goals')) return;
    const step = (id: string, title: string, o: object = {}) => ({ id, goalId: 'g1', title, kind: 'timer', durationSec: 300, createdAt: Number(id.slice(1)), updatedAt: 1, ...o });
    localStorage.setItem('remeed-goals', JSON.stringify({
      state: {
        goals: [{ id: 'g1', title: 'Dîner', accent: 'clay', createdAt: 1, updatedAt: 1 }],
        steps: [step('s1', 'Pâtes')],
      },
      version: 1,
    }));
  });
});

test('start, pause, resume and quick-end a timer', async ({ page }) => {
  await page.goto('goals/g1');
  const row = page.getByTestId('goal-step').filter({ hasText: 'Pâtes' });
  await expect(row.getByRole('timer')).toHaveText('5:00');

  await button(page, 'Démarrer').tap();
  await page.clock.fastForward(61_000);
  await expect(row.getByRole('timer')).toHaveText('3:59');

  await button(page, 'Pause').tap();
  await page.clock.fastForward(60_000);
  await expect(row.getByRole('timer')).toHaveText('3:59');
  await button(page, 'Reprendre').tap();
  await page.clock.fastForward(30_000);
  await expect(row.getByRole('timer')).toHaveText('3:29');

  // Running timers keep their end across a reload.
  await page.reload();
  await expect(row.getByRole('timer')).toHaveText(/^3:[0-2]\d$/);

  await button(page, 'Terminer').tap();
  await expect(row.getByRole('timer')).toHaveText('0:00');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await expect(button(page, 'Démarrer')).toHaveCount(0);

  await button(page, 'Remettre à zéro').tap();
  await expect(row.getByRole('timer')).toHaveText('5:00');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
});

test('a timer that runs out finishes by itself and rings until Stop', async ({ page }) => {
  await page.goto('goals/g1');
  await button(page, 'Démarrer').tap();
  await page.clock.fastForward(301_000);
  await expect(page.getByTestId('alarm-banner')).toContainText('⏱ Pâtes terminé');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await button(page, 'Arrêter').tap();
  await expect(page.getByTestId('alarm-banner')).toHaveCount(0);
});

test('add a timer step from the add panel', async ({ page }) => {
  await page.goto('goals/g1?add=1');
  await field(page, 'Étapes, une par ligne').fill('Infusion');
  await button(page, 'Minuteur').tap();
  await field(page, 'Durée (minutes, ou mm:ss)').fill('1:30');
  await button(page, 'Ajouter (1)').tap();
  const row = page.getByTestId('goal-step').filter({ hasText: 'Infusion' });
  await expect(row.getByRole('timer')).toHaveText('1:30');
});
