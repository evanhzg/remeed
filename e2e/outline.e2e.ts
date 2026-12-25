import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

const steps = (page: Page) => page.getByTestId('goal-step');

/** Drags a row of the reorder view by its handle, to the middle of another row (a bit past it, in the way it goes). */
async function drag(page: Page, from: string, to: string) {
  const a = (await page.getByTestId(`drag-${from}`).boundingBox())!;
  const b = (await page.getByTestId(`drag-${to}`).boundingBox())!;
  const x = a.x + a.width / 2;
  await page.mouse.move(x, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(x, b.y + b.height / 2 + Math.sign(b.y - a.y) * 4, { steps: 5 });
  await page.mouse.up();
}

test.describe('goal steps', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (localStorage.getItem('remeed-goals')) return;
      const step = (id: string, title: string, o: object = {}) => ({ id, goalId: 'g1', title, kind: 'check', createdAt: Number(id.slice(1)), updatedAt: 1, ...o });
      localStorage.setItem('remeed-goals', JSON.stringify({
        state: {
          goals: [{ id: 'g1', title: 'Mieux dormir', accent: 'sage', groupBy: 'chapter', createdAt: 1, updatedAt: 1 }],
          steps: [
            step('s1', 'Marcher', { chapter: 'Semaine 1', done: true, doneAt: 5 }),
            step('s2', "Verres d’eau", { chapter: 'Semaine 1', kind: 'counter', value: 2, target: 3 }),
            step('s3', 'Lire', { chapter: 'Semaine 2' }),
            step('s4', 'Écrans coupés', { chapter: 'Semaine 3', kind: 'number', value: 4, target: 10, unit: 'km' }),
          ],
        },
        version: 1,
      }));
    });
    await page.goto('goals/g1');
  });

  test('a step is repeated in every chapter, at zero, and everything is numbered', async ({ page }) => {
    const groups = page.getByTestId('step-group');
    await expect(groups.nth(0)).toContainText(/1\s+Semaine 1/);
    await expect(steps(page).nth(1)).toContainText("1.2");
    await button(page, "Détails de Verres d’eau").tap();
    await button(page, 'Répéter…').tap();
    await button(page, 'Dans tous les autres chapitres (2)').tap();
    await expect(page.getByTestId('step-sheet')).toHaveCount(0);
    await expect(steps(page)).toHaveCount(6);
    await expect(groups.nth(1).getByTestId('goal-step').nth(1)).toContainText("2.2");
    await expect(groups.nth(1).getByTestId('goal-step').nth(1)).toContainText('0 / 3');
    await expect(groups.nth(2).getByTestId('goal-step').nth(1)).toContainText("Verres d’eau");
    await expect(groups.nth(0)).toContainText('2 / 3');

    // A whole chapter again: "Semaine 3" is followed by "Semaine 4", with the same steps.
    await button(page, 'Modifier le chapitre Semaine 3').tap();
    await button(page, 'Dupliquer le chapitre').tap();
    await expect(groups).toHaveCount(4);
    await expect(groups.nth(3)).toContainText(/4\s+Semaine 4/);
    await expect(groups.nth(3).getByTestId('goal-step')).toHaveCount(2);

    // New steps can go in every chapter at once.
    await expect(page.getByRole('dialog')).toHaveCount(0); // closing, the sheet still holds the focus
    await button(page, 'Ajouter des étapes').tap();
    await field(page, 'Étapes, une par ligne').fill('Bilan');
    await button(page, 'Chapitre : Sans chapitre').tap();
    await page.getByRole('radio', { name: 'Tous les chapitres (4)' }).tap();
    await button(page, 'Ajouter (1)').tap();
    await expect(steps(page).filter({ hasText: 'Bilan' })).toHaveCount(4);
  });

  test('steps and chapters move by drag and by arrows, and stay put after a reload', async ({ page }) => {
    // Tall enough that no drop falls near the bottom edge, where the page scrolls along.
    await page.setViewportSize({ width: 393, height: 852 });
    const groups = page.getByTestId('step-group');
    await button(page, 'Réorganiser').tap();
    // "Marcher" goes under "Lire", so into the second chapter.
    await drag(page, 'Marcher', 'Lire');
    await button(page, 'Terminé').tap();
    await expect(groups.nth(0).getByTestId('goal-step')).toHaveCount(1);
    await expect(groups.nth(1).getByTestId('goal-step')).toContainText(['Lire', 'Marcher']);
    await expect(page.getByRole('checkbox', { name: 'Marcher' })).toBeChecked();

    // The last chapter to the top, with its step.
    await button(page, 'Réorganiser').tap();
    await drag(page, 'Semaine 3', 'Semaine 1');
    await button(page, 'Descendre Lire').tap();
    await button(page, 'Terminé').tap();
    await page.reload();
    await expect(groups.nth(0)).toContainText(/1\s+Semaine 3/);
    await expect(groups.nth(0)).toContainText('Écrans coupés');
    await expect(groups.nth(1)).toContainText(/2\s+Semaine 1/);
    await expect(groups.nth(2).getByTestId('goal-step')).toContainText(['Marcher', 'Lire']);
  });

  test('a number is stepped, held, or typed', async ({ page }) => {
    const value = field(page, 'Écrans coupés : valeur');
    await button(page, 'Écrans coupés : plus').tap();
    await expect(value).toHaveValue('4,5');
    await button(page, 'Écrans coupés : moins').tap();
    await button(page, 'Écrans coupés : moins').tap();
    await expect(value).toHaveValue('3,5');
    // Held: it runs, and what it reached is kept.
    await button(page, 'Écrans coupés : plus').click({ delay: 1200 });
    await expect.poll(async () => Number((await value.inputValue()).replace(',', '.'))).toBeGreaterThan(5);
    const reached = await value.inputValue();
    await page.reload();
    await expect(value).toHaveValue(reached);
    await value.fill('7');
    await value.press('Enter');
    await page.reload();
    await expect(value).toHaveValue('7');
  });
});

test('a to-do list: numbered, quantities stepped, entries duplicated and reordered', async ({ page }) => {
  await page.goto('plan?tab=lists');
  await button(page, 'Nouvelle liste').tap();
  await field(page, 'Nom de la liste').fill('Maison');
  await button(page, 'À faire').tap();
  await button(page, 'Créer').tap();
  const input = field(page, 'Ajouter un article');
  for (const text of ['Vitres', 'Poussière', 'Linge']) {
    await input.fill(text);
    await input.press('Enter');
  }
  const rows = page.getByTestId('to-buy').getByTestId('list-entry');
  await expect(rows).toContainText(['1Vitres', '2Poussière', '3Linge']);
  await button(page, 'Modifier Vitres').tap();
  await button(page, 'Quantité : plus').tap();
  await button(page, 'Quantité : plus').tap();
  await button(page, 'Enregistrer').tap();
  await expect(rows.first()).toContainText('× 3');
  await button(page, /^Modifier Vitres/).tap();
  await button(page, 'Dupliquer').tap();
  await expect(rows).toContainText(['Vitres', 'Vitres', 'Poussière', 'Linge']);
  await button(page, 'Options de Maison').tap();
  await button(page, 'Réorganiser').tap();
  await drag(page, 'Linge', 'Poussière');
  await button(page, 'Terminé').tap();
  await expect(rows).toContainText(['Vitres', 'Vitres', 'Linge', 'Poussière']);
});
