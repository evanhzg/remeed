import type { Page } from '@playwright/test';
import { button, expect, field, test, CONFIRM_MS } from './fixtures';

// Wednesday 16 December 2026, 10:00 in Paris.
test.beforeEach(({ page }) => page.clock.install({ time: new Date('2026-12-16T09:00:00Z') }));

const blocks = (page: Page) => page.getByTestId('block');
const exercises = (page: Page) => page.getByTestId('exercise');

test('a routine from a model: edit, repeat, plan a day, reorder', async ({ page }) => {
  await page.goto('plan?tab=lists');
  await button(page, 'Nouvelle liste').tap();
  await button(page, 'Sport').tap();
  await button(page, 'Haut du corps').tap();
  await button(page, 'Créer').tap();
  await expect(page.getByRole('heading', { name: 'Haut du corps' })).toBeVisible();
  await expect(blocks(page)).toHaveCount(3);
  await expect(exercises(page)).toHaveCount(10);
  await expect(page.getByTestId('page-summary')).toContainText('10 exercices');
  await expect(blocks(page).nth(1)).toContainText('2.1');
  await expect(exercises(page).nth(3)).toContainText('3 × 10 · 8 kg · repos 1:30');

  // Numbers are stepped.
  await exercises(page).nth(3).tap();
  const sheet = page.getByTestId('exercise-sheet');
  await button(page, 'Séries : plus').tap();
  await button(page, 'Répétitions : moins').tap();
  await button(page, 'Poids : plus').tap();
  await button(page, 'Poids : plus').tap();
  await button(page, 'Poids : plus').tap();
  await button(page, 'Repos : moins').tap();
  await sheet.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(exercises(page).nth(3)).toContainText('4 × 9 · 12,5 kg · repos 1:15');

  // The same exercise in another block.
  await exercises(page).nth(3).tap();
  await button(page, 'Répéter…').tap();
  await button(page, 'Dans « Échauffement »').tap();
  await expect(exercises(page)).toHaveCount(11);
  await expect(blocks(page).first()).toContainText('1.4');

  // Rounds make a circuit of a block.
  await button(page, 'Modifier le bloc Force').tap();
  await button(page, 'Tours : plus').tap();
  await page.getByTestId('block-sheet').getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(blocks(page).nth(1)).toContainText('2 tours');

  // From the catalogue, and one of one's own.
  await button(page, 'Ajouter un exercice · Étirements').tap();
  await field(page, 'Chercher, ou écrire le vôtre').fill('gainage');
  await button(page, 'Gainage').tap();
  await expect(button(page, 'Gainage, × 1')).toBeVisible();
  await field(page, 'Chercher, ou écrire le vôtre').fill('Yoga du soir');
  await button(page, 'Ajouter « Yoga du soir »').tap();
  await page.getByTestId('exercise-picker').getByRole('button', { name: 'Fermer' }).last().tap();
  await expect(blocks(page).nth(2)).toContainText('Yoga du soir');
  await expect(exercises(page)).toHaveCount(13);

  await button(page, 'Réorganiser').tap();
  await button(page, 'Monter Étirements').tap();
  await button(page, 'Terminé').tap();
  await expect(blocks(page).nth(1)).toContainText('Étirements');

  // Planned on Wednesdays: it shows on Today.
  await button(page, 'Mercredi').tap();
  await page.goto('./');
  await expect(page.getByTestId('today-workouts')).toContainText('Haut du corps');
  await expect(page.getByTestId('today-workouts')).toContainText("Prévue aujourd'hui");
  await page.getByTestId('today-workouts').getByRole('link').tap();
  await expect(page.getByRole('heading', { name: 'Haut du corps' })).toBeVisible();

  await button(page, 'Options de Haut du corps').tap();
  await button(page, 'Dupliquer la séance').tap();
  await expect(page.getByRole('heading', { name: 'Haut du corps 2' })).toBeVisible();
  await expect(exercises(page)).toHaveCount(13);
});

test.describe('doing it', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (localStorage.getItem('remeed-lists')) return;
      const ex = (id: string, text: string, order: number, chapter: string, x: object) => ({ id, listId: 'w', text, order, chapter, done: false, createdAt: 1, updatedAt: 1, ex: x });
      const past = { startedAt: Date.parse('2026-12-14T08:00:00Z'), endedAt: Date.parse('2026-12-14T08:30:00Z'), planned: 2, exercises: [{ itemId: 'b', name: 'Squats', sets: [{ reps: 10, kg: 20 }, { reps: 8, kg: 20 }] }] };
      localStorage.setItem('remeed-lists', JSON.stringify({
        state: {
          lists: [{ id: 'w', name: 'Jambes', kind: 'workout', days: [3], chapters: [{ name: 'Échauffement', order: 0 }, { name: 'Force', order: 1 }], createdAt: 1, updatedAt: 2 }],
          entries: [
            ex('a', 'Gainage', 1, 'Échauffement', { measure: 'time', sets: 1, sec: 30, rest: 0 }),
            ex('b', 'Squats', 2, 'Force', { measure: 'reps', sets: 2, reps: 10, kg: 20, rest: 60 }),
            ex('c', 'Marche', 3, 'Force', { measure: 'distance', sets: 1, km: 2, rest: 0 }),
            { id: 's', listId: 'w', text: '', done: true, createdAt: 1, updatedAt: 1, session: past },
          ],
          history: {},
          seeded: true,
        },
        version: 0,
      }));
    });
  });

  test('set by set, with the rest, until the summary', async ({ page }) => {
    await page.goto('lists/w');
    await expect(page.getByTestId('session')).toHaveCount(1);
    await expect(exercises(page)).toHaveCount(3);
    await button(page, 'Commencer la séance').tap();

    // A timed set counts down and records itself.
    const card = page.getByTestId('set-card');
    await expect(card).toContainText('Gainage');
    await expect(page.getByText('Série 1 sur 4')).toBeVisible();
    await button(page, 'Démarrer').tap();
    await page.clock.fastForward(10_000);
    await expect(card.getByRole('timer')).toHaveText('0:20');
    await button(page, 'Pause').tap();
    await page.clock.fastForward(60_000);
    await expect(card.getByRole('timer')).toHaveText('0:20');
    await button(page, 'Démarrer').tap();
    await page.clock.fastForward(21_000);

    await expect(card).toContainText('Squats');
    await expect(card).toContainText('Série 1 / 2');
    await expect(card).toContainText('La dernière fois : 10 × 20 kg, 8 × 20 kg');
    await button(page, 'Poids : plus').tap();
    await button(page, 'Série faite').tap();
    const rest = page.getByTestId('rest-card');
    await expect(rest.getByRole('timer')).toHaveText('1:00');
    await button(page, '+15 s').tap();
    await expect(rest.getByRole('timer')).toHaveText('1:15');

    // Left and come back to: the rest went on meanwhile.
    await button(page, 'Retour').tap();
    await button(page, 'Reprendre plus tard').tap();
    // Back on the routine first: a page opened while the browser still goes back would be undone by it.
    await expect(page.getByRole('heading', { name: 'Jambes' })).toBeVisible();
    await expect(page).toHaveURL(/\/lists\/w$/);
    await page.goto('./');
    await expect(page.getByTestId('today-workouts')).toContainText('Séance en cours');
    await page.clock.fastForward(30_000);
    await page.getByTestId('today-workouts').getByRole('link').tap();
    await expect(rest).toBeVisible();
    await page.clock.fastForward(60_000);
    await expect(card).toContainText('Série 2 / 2');
    // The new weight is kept for the next set.
    await expect(field(page, 'Poids')).toHaveValue('22,5');
    await button(page, 'Répétitions : moins').tap();
    await button(page, 'Série faite').tap();
    await button(page, 'Passer le repos').tap();

    await expect(card).toContainText('Marche');
    await button(page, 'Distance : plus').tap();
    await button(page, 'Fait').tap();

    const summary = page.getByTestId('workout-summary');
    await expect(summary).toContainText('Bien joué !');
    await expect(page.getByTestId('record')).toContainText('Nouveau record : Squats, 22,5 kg');
    await expect(page.getByText('4 / 4')).toBeVisible();
    await expect(page.getByText('2,1 km').first()).toBeVisible();
    await button(page, 'Dur').tap();
    await button(page, 'Enregistrer la séance').tap();

    await expect(page.getByRole('heading', { name: 'Jambes' })).toBeVisible();
    await expect(page.getByTestId('session')).toHaveCount(2);
    await expect(page.getByTestId('session').first()).toContainText('4/4 séries · 428 kg · 2,1 km · Dur');
    // Next time starts from the new weight, and today's is done.
    await expect(exercises(page).nth(1)).toContainText('2 × 10 · 22,5 kg');
    await page.goto('./');
    await expect(page.getByTestId('today-workouts')).toHaveCount(0);
    await page.goto('plan?tab=lists');
    await expect(page.getByTestId('list-card').filter({ hasText: 'Jambes' })).toContainText('3 exercices');
  });

  test('skipped, finished early, or dropped', async ({ page }) => {
    await page.goto('lists/w');
    await button(page, 'Commencer la séance').tap();
    await button(page, "Passer l'exercice").tap();
    await button(page, 'Série faite').tap();
    await button(page, 'Retour').tap();
    await button(page, 'Terminer maintenant').tap();
    await expect(page.getByText('1 / 4')).toBeVisible();
    await button(page, 'Continuer').tap();
    await expect(page.getByTestId('set-card')).toContainText('Série 2 / 2');
    await button(page, 'Retour').tap();
    await button(page, 'Abandonner la séance').tap();
    await page.waitForTimeout(CONFIRM_MS);
    await button(page, 'Toucher encore pour abandonner').tap();
    await expect(button(page, 'Commencer la séance')).toBeVisible();
    await expect(page.getByTestId('session')).toHaveCount(1);
  });

  test('a workout link without one under way leads to its routine', async ({ page }) => {
    await page.goto('lists/play/w');
    await expect(button(page, 'Commencer la séance')).toBeVisible();
  });
});
