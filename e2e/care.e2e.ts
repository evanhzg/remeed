import type { Page } from '@playwright/test';
import { button, expect, field, tab, test, CONFIRM_MS } from './fixtures';

type Care = { conditions: string[]; measures: string[]; custom: object[]; plan?: object } | null;
const seed = (page: Page, care: Care, tracks: object[] = []) =>
  page.addInitScript(([c, t]) => {
    if (!localStorage.getItem('care-seeded')) {
      localStorage.setItem('care-seeded', '1');
      localStorage.setItem('remeed-care', JSON.stringify({ state: { care: c, tracks: t }, version: 0 }));
    }
  }, [care, tracks] as const);
// The page runs in Paris: count days there, not in the runner's zone (UTC on CI, a day behind after 23:00).
const daysAgo = (n: number) => {
  const [y, m, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n, 8)).toISOString(); // 9:00 or 10:00 in Paris
};
const check = (n: number, values: Record<string, number>, note?: string) => ({ id: `k${n}`, kind: 'check', at: daysAgo(n), values, note });
const MIND: Care = { conditions: ['depression'], measures: ['mood', 'energy', 'sleep'], custom: [] };

test('choosing conditions shapes the app: no diabetes, nothing about glucose', async ({ page }) => {
  await seed(page, null);
  await page.goto('./');
  await page.getByTestId('care-ask').getByRole('button', { name: 'Choisir' }).tap();
  await expect(page).toHaveURL(/settings\/care$/);
  await button(page, 'Migraine').tap();
  const measures = page.getByTestId('measures');
  await expect(measures.getByRole('button', { name: 'Mal de tête' })).toHaveAttribute('aria-pressed', 'true');
  await expect(measures.getByRole('button', { name: 'Sommeil', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // One of their own.
  await button(page, 'Ajouter le mien').tap();
  await field(page, 'Quoi suivre (ex. Café)').fill('Café');
  await button(page, 'Un nombre').tap();
  await field(page, 'Unité (facultatif)').fill('tasses');
  await button(page, 'Ajouter').tap();
  await expect(measures.getByRole('button', { name: 'Café', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Me le rappeler chaque soir').tap();
  await expect(page.getByText('Rappel du soir activé')).toBeVisible();

  await page.goto('settings');
  const menu = page.getByTestId('settings-menu');
  await expect(menu.getByRole('link', { name: 'Ma santé, 3 mesures' })).toBeVisible();
  for (const gone of [/^Diabète/, /^Capteur/, /^Repas/]) await expect(menu.getByRole('link', { name: gone })).toHaveCount(0);

  await page.goto('./');
  await expect(page.getByTestId('care-today')).toBeVisible();
  await expect(page.getByText('Saisir une première mesure')).toHaveCount(0);
  await button(page, 'Ajout rapide').tap();
  const add = page.getByTestId('quick-add');
  await expect(add.getByRole('button', { name: 'Faire le point' })).toBeVisible();
  await expect(add.getByRole('button', { name: 'Glycémie' })).toHaveCount(0);
  await add.getByRole('button', { name: 'Faire le point' }).tap();

  // A check-in with a level, a number and their own measure.
  await expect(button(page, 'Enregistrer')).toBeDisabled();
  await button(page, 'Mal de tête 6 sur 10').tap();
  await page.getByTestId('measure-sleep').getByRole('button').last().tap();
  await field(page, 'Un mot sur la journée').fill('Orage');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByTestId('care-today')).toContainText('Mal de tête 6 / 10');
  await expect(page).toHaveURL(/\/$/); // going back, unfinished, would cancel the next address
  // The evening reminder has nothing left to ask.
  await page.goto('plan');
  await expect(page.getByTestId('done-today')).toContainText('Faire le point');
  await tab(page, 'Suivi').tap();
  await expect(page.getByTestId('chart-headache')).toContainText('6 / 10');
  await button(page, 'Journal').tap();
  await expect(page.getByTestId('check-row')).toContainText('Orage');
});

test('one tap on a face notes the mood; details, editing and deleting', async ({ page }) => {
  await seed(page, MIND);
  await page.goto('./');
  const card = page.getByTestId('care-today');
  await card.getByRole('button', { name: 'Bien', exact: true }).tap();
  await expect(card).toContainText('Bien');
  await card.getByRole('button', { name: 'Détails' }).tap();
  await expect(page.getByTestId('measure-mood').getByRole('button', { name: 'Bien', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Énergie 7 sur 10').tap();
  await button(page, 'Enregistrer').tap();
  await expect(card).toContainText('Énergie 7 / 10');
  await page.reload();
  await expect(card).toContainText('Énergie 7 / 10');
  await card.getByRole('button', { name: 'Détails' }).tap();
  await button(page, 'Supprimer').tap();
  await page.waitForTimeout(CONFIRM_MS);
  await button(page, 'Supprimer ?').tap();
  await expect(card).toContainText('Comment allez-vous aujourd’hui ?');
});

test.describe('an English phone', () => {
  test.use({ locale: 'en-US' });
  test('asks "Delete?" before deleting a check-in, without the French space', async ({ page }) => {
    await seed(page, MIND);
    await page.goto('./');
    const card = page.getByTestId('care-today');
    await card.getByRole('button', { name: 'Good', exact: true }).tap();
    await card.getByRole('button', { name: 'Details' }).tap();
    await button(page, 'Delete').tap();
    await page.waitForTimeout(CONFIRM_MS);
    await expect(button(page, 'Delete?')).toBeVisible();
    await button(page, 'Delete?').tap();
    await expect(card).toContainText('How are you today?');
  });
});

test('diabetes and something else: Suivi switches between the two', async ({ page }) => {
  await seed(page, { ...MIND!, conditions: ['diabetes', 'depression'] }, [check(0, { mood: 4, sleep: 7.5 }), check(1, { mood: 2, sleep: 5 }), check(3, { mood: 3 })]);
  await page.goto('./follow');
  await expect(page.getByText('Saisir une première mesure')).toBeVisible();
  await button(page, 'Mes points').tap();
  await expect(page.getByTestId('chart-mood')).toContainText('3 / 5');
  await expect(page.getByTestId('chart-sleep')).toContainText('6,3 h');
  // Touching a day reads it.
  const plot = page.getByTestId('chart-mood').getByRole('img');
  const box = (await plot.boundingBox())!;
  await plot.hover({ position: { x: box.width - 14, y: 40 } });
  await expect(page.getByTestId('chart-mood')).toContainText('Bien');
});

test('PHQ-9: every answer is needed, the score has its band and comes with the next date', async ({ page }) => {
  await seed(page, MIND);
  await page.goto('./questionnaire/phq9');
  await expect(button(page, 'Voir mon résultat')).toBeDisabled();
  for (let i = 1; i <= 8; i++) await page.getByTestId(`question-${i}`).getByRole('button', { name: i <= 4 ? 'Plus de la moitié des jours' : 'Plusieurs jours', exact: true }).tap();
  await expect(page.getByText('Encore 1 question')).toBeVisible();
  await page.getByTestId('question-9').getByRole('button', { name: 'Jamais' }).tap();
  await expect(page.getByTestId('help-first')).toHaveCount(0);
  await button(page, 'Voir mon résultat').tap();
  const result = page.getByTestId('test-result');
  await expect(result).toContainText('12');
  await expect(result).toContainText('Symptômes modérés');
  await expect(result).toContainText('Un score n’est pas un diagnostic');
  await expect(page.getByText('À refaire dans 14 jours')).toBeVisible();
});

test('PHQ-9: the ninth question shows help at once, and again above the score', async ({ page }) => {
  await seed(page, MIND);
  await page.goto('./questionnaire/phq9');
  await page.getByTestId('question-9').getByRole('button', { name: 'Plusieurs jours' }).tap();
  await expect(page.getByTestId('help-first').getByRole('button', { name: 'Appeler 3114' })).toBeVisible();
  for (let i = 1; i <= 8; i++) await page.getByTestId(`question-${i}`).getByRole('button', { name: 'Jamais' }).tap();
  await button(page, 'Voir mon résultat').tap();
  await expect(page.getByTestId('test-result')).toContainText('Symptômes minimes');
  const help = (await page.getByTestId('help-first').boundingBox())!;
  const score = (await page.getByTestId('test-result').boundingBox())!;
  expect(help.y).toBeLessThan(score.y);
});

test('the support plan: written once, people to call first', async ({ page }) => {
  await seed(page, MIND);
  await page.goto('./support');
  await expect(button(page, 'Appeler 3114')).toBeVisible();
  await expect(button(page, 'Appeler 15 (Samu)')).toBeVisible();
  await button(page, 'Remplir').tap();
  await field(page, 'Nom').fill('Sam');
  await field(page, 'Téléphone').fill('06 12 34 56 78');
  await field(page, 'Ce qui me fait du bien').fill('Marcher');
  await button(page, 'Enregistrer').tap();
  await expect(button(page, 'Appeler Sam')).toBeVisible();
  await expect(page.getByText('Marcher')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Appeler Sam')).toBeVisible();
});

test('the lowest field of the support plan rises above the save bar and the tab bar when typed in', async ({ page }) => {
  await seed(page, MIND);
  await page.goto('./support');
  await button(page, 'Remplir').tap();
  const last = page.getByRole('textbox').last();
  // Typing in it, as on a phone: the field is focused, then grows.
  await last.focus();
  await last.pressSequentially('Une ligne\nPuis une autre\nEt encore une\nEt une dernière');
  await page.waitForTimeout(500);
  const [box, bar] = await Promise.all([last.boundingBox(), page.getByTestId('save-footer').boundingBox()]);
  expect(box!.y + box!.height).toBeLessThanOrEqual(bar!.y);
});

test('a hard week gets a gentle word, and the doctor summary leaves the notes out unless asked', async ({ page }) => {
  await seed(page, MIND, [0, 1, 2, 3, 4].map((n) => check(n, { mood: 1 + (n % 2) }, n === 0 ? 'Fatigue' : undefined)));
  await page.goto('./');
  await page.getByTestId('low-spell').getByRole('button', { name: 'Mon plan de soutien' }).tap();
  await expect(page).toHaveURL(/support$/);
  await page.goto('./report');
  const text = page.getByTestId('report');
  await expect(text).toContainText('Humeur : 1,4 / 5');
  await expect(text).not.toContainText('Fatigue');
  await button(page, 'Inclure mes notes').tap();
  await expect(text).toContainText('Fatigue');
});
