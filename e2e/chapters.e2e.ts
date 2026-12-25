import { button, expect, field, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-16T09:00:00Z') });
  await page.addInitScript(() => {
    if (localStorage.getItem('remeed-goals')) return;
    const step = (id: string, title: string, o: object = {}) => ({ id, goalId: 'g1', title, kind: 'check', createdAt: Number(id.slice(1)), updatedAt: 1, ...o });
    localStorage.setItem('remeed-goals', JSON.stringify({
      state: {
        goals: [{ id: 'g1', title: 'Courir un 10 km', accent: 'sage', createdAt: 1, updatedAt: 1 }],
        steps: [
          step('s1', 'Chaussures', { chapter: 'Matériel', done: true, doneAt: 5 }),
          step('s2', 'Montre', { chapter: 'Matériel' }),
          step('s3', 'Sortie 5 km', { chapter: 'Entraînement', due: '2026-12-16' }),
          step('s4', 'Inscription', { due: '2026-12-10' }),
        ],
      },
      version: 1,
    }));
  });
});

test('steps group into chapters with their own progress, by time and by priority', async ({ page }) => {
  await page.goto('goals/g1');
  await expect(page.getByTestId('goal-step')).toHaveCount(4);
  await expect(page.getByTestId('step-group')).toHaveCount(1);

  await button(page, 'Chapitres').tap();
  const groups = page.getByTestId('step-group');
  await expect(groups).toHaveCount(3);
  await expect(groups.nth(0)).toContainText('Matériel');
  await expect(groups.nth(0)).toContainText('1/2 · 50 %');
  await expect(groups.nth(1)).toContainText('Entraînement');
  await expect(groups.nth(1)).toContainText('0/1 · 0 %');
  await expect(groups.nth(2)).toContainText('Sans chapitre');

  await button(page, 'Par date').tap();
  await expect(groups.nth(0)).toContainText('En retard');
  await expect(groups.nth(1)).toContainText("Aujourd’hui");

  // The mode is kept on the goal.
  await page.reload();
  await expect(groups.nth(0)).toContainText('En retard');
  await button(page, 'Liste').tap();
  await expect(groups).toHaveCount(1);
});

test('a step takes a chapter from its sheet, and new steps from the add form', async ({ page }) => {
  await page.goto('goals/g1');
  await page.getByRole('button', { name: 'Détails de Inscription', exact: true }).tap();
  const sheet = page.getByTestId('step-sheet');
  // A dropdown of the goal's chapters; Save stays off until something changed.
  await expect(sheet.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Chapitre : Sans chapitre' }).tap();
  await sheet.getByRole('radio', { name: 'Matériel' }).tap();
  await sheet.getByRole('button', { name: 'Enregistrer', exact: true }).tap();

  await button(page, 'Chapitres').tap();
  await expect(page.getByTestId('step-group')).toHaveCount(2);
  await expect(page.getByTestId('step-group').first()).toContainText('1/3');
});

test('a new chapter from a step\'s dropdown', async ({ page }) => {
  await page.goto('goals/g1');
  await page.getByRole('button', { name: 'Détails de Inscription', exact: true }).tap();
  const sheet = page.getByTestId('step-sheet');
  await sheet.getByRole('button', { name: 'Chapitre : Sans chapitre' }).tap();
  await sheet.getByRole('button', { name: 'Nouveau chapitre…' }).tap();
  await field(page, 'Nom').fill('Administratif');
  await button(page, 'OK').tap();
  await sheet.getByRole('button', { name: 'Enregistrer', exact: true }).tap();
  await button(page, 'Chapitres').tap();
  await expect(page.getByTestId('step-group').last()).toContainText('Administratif');
});

test('chapters roll up and down, remembered on this device, with a date and an editor', async ({ page }) => {
  await page.goto('goals/g1');
  await button(page, 'Chapitres').tap();
  const groups = page.getByTestId('step-group');
  await expect(page.getByTestId('goal-step')).toHaveCount(4);

  await button(page, 'Replier Matériel').tap();
  await expect(page.getByTestId('goal-step')).toHaveCount(2);
  await expect(groups.first()).toContainText('1/2 · 50 %');
  await page.reload();
  await expect(page.getByTestId('goal-step')).toHaveCount(2);
  await button(page, 'Tout replier').tap();
  await expect(page.getByTestId('goal-step')).toHaveCount(0);
  await button(page, 'Tout déplier').tap();
  await expect(page.getByTestId('goal-step')).toHaveCount(4);
  await button(page, 'Tout replier').tap();
  await button(page, 'Déplier Entraînement').tap();
  await expect(page.getByTestId('goal-step')).toHaveCount(1);

  // Edit: rename and date; the steps follow the new name.
  await button(page, 'Modifier le chapitre Matériel').tap();
  const sheet = page.getByTestId('chapter-sheet');
  await expect(sheet.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
  await field(page, 'Nom').fill('Équipement');
  await sheet.getByRole('button', { name: 'Enregistrer', exact: true }).tap();
  await expect(groups.first()).toContainText('Équipement');
  await button(page, 'Déplier Équipement').tap();
  await expect(page.getByTestId('goal-step').filter({ hasText: 'Montre' })).toBeVisible();
});

test('a chapter date shows in the time grouping and once on Today', async ({ page }) => {
  await page.addInitScript(() => {
    const raw = JSON.parse(localStorage.getItem('remeed-goals')!);
    if (!raw.state.goals[0].chapters) {
      raw.state.goals[0].chapters = [{ name: 'Matériel', due: '2026-12-14' }];
      localStorage.setItem('remeed-goals', JSON.stringify(raw));
    }
  });
  await page.goto('goals/g1');
  await button(page, 'Chapitres').tap();
  await expect(page.getByTestId('step-group').first()).toContainText('en retard');
  await button(page, 'Par date').tap();
  await expect(page.getByTestId('chapter-mark')).toHaveCount(1);
  await expect(page.getByTestId('chapter-mark')).toContainText('Chapitre Matériel');

  await page.goto('./');
  const today = page.getByTestId('today-steps');
  await expect(today).toContainText('Chapitre Matériel');
  await expect(today).toContainText('1 étape à faire');
});
