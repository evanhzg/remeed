import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

// Wednesday 16 December 2026, 10:00 in Paris.
test.beforeEach(({ page }) => page.clock.install({ time: new Date('2026-12-16T09:00:00Z') }));

const steps = (page: Page) => page.getByTestId('goal-step');
const stepRow = (page: Page, name: string) => steps(page).filter({ has: page.getByRole('button', { name: `Détails de ${name}`, exact: true }) });

const lines = (page: Page) => field(page, 'Étapes, une par ligne');

async function addStep(page: Page, title: string) {
  await lines(page).fill(title);
  await button(page, 'Ajouter (1)').tap();
}

test('create a goal, add a step of each kind, act on each, postpone, and keep it after a reload', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Objectifs').tap();
  await expect(page.getByText('Aucun objectif.')).toBeVisible();

  await button(page, 'Nouvel objectif').tap();
  await field(page, 'Titre').fill('Courir un 10 km');
  await page.getByRole('radio', { name: 'Sauge' }).tap();
  await button(page, 'Créer').tap();
  await expect(page.getByRole('heading', { name: 'Courir un 10 km' })).toBeVisible();
  await expect(lines(page)).toBeFocused();

  // One of each kind.
  await addStep(page, 'Acheter des chaussures');
  await expect(lines(page)).toHaveValue('');
  await button(page, 'Compteur').tap();
  await field(page, 'Cible').fill('3');
  await addStep(page, 'Sorties');
  await button(page, 'Nombre').tap();
  await field(page, 'Cible').fill('10');
  await field(page, 'Unité').fill('km');
  await addStep(page, 'Plus longue sortie');
  await button(page, 'Paliers').tap();
  await expect(field(page, 'Paliers, un par ligne')).toHaveValue('À faire\nCommencé\nFait');
  await addStep(page, 'Inscription');
  await expect(steps(page)).toHaveCount(4);

  // Each control acts in place.
  await page.getByRole('checkbox', { name: 'Acheter des chaussures' }).tap();
  await expect(page.getByRole('checkbox', { name: 'Acheter des chaussures' })).toBeChecked();
  await button(page, 'Sorties : un de plus').tap();
  await button(page, 'Sorties : un de plus').tap();
  await expect(stepRow(page, 'Sorties')).toContainText('2 / 3');
  await field(page, 'Plus longue sortie : valeur').fill('4,5');
  await field(page, 'Plus longue sortie : valeur').press('Enter');
  await expect(stepRow(page, 'Plus longue sortie')).toContainText('/ 10 km');
  await page.getByRole('radio', { name: 'Commencé' }).tap();
  await expect(page.getByRole('radio', { name: 'Commencé' })).toBeChecked();
  await expect(stepRow(page, 'Inscription')).toContainText('Commencé');
  // (1 + 2/3 + 0.45 + 1/2) / 4 ≈ 65 %
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '65');
  await expect(page.getByText('1 étape sur 4').filter({ visible: true })).toBeVisible();

  // Details: a due date today with its reminder.
  await button(page, 'Détails de Sorties').tap();
  const sheet = page.getByTestId('step-sheet');
  await sheet.getByLabel('Pour le', { exact: true }).fill('2026-12-16');
  await sheet.getByRole('switch', { name: 'Me le rappeler' }).tap();
  await sheet.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(stepRow(page, 'Sorties')).toContainText("aujourd’hui");

  // Postpone three times: the third shows quietly.
  const postpone = async (choice: RegExp | string) => {
    await stepRow(page, 'Sorties').getByRole('button', { name: /^(Reporter|Planifier) «\sSorties\s»$/ }).tap();
    await page.getByTestId('postpone-sheet').getByRole('button', { name: choice }).tap();
    await expect(page.getByTestId('postpone-sheet')).toHaveCount(0);
  };
  await postpone(/^Demain, jeu\. 17 déc\./);
  await expect(stepRow(page, 'Sorties')).toContainText('demain');
  await postpone(/^Ce week-end, sam\. 19 déc\./);
  await expect(stepRow(page, 'Sorties')).toContainText('sam. 19 déc.');
  await expect(stepRow(page, 'Sorties')).not.toContainText('reporté');
  await postpone(/^Semaine prochaine, lun\. 21 déc\./);
  await expect(stepRow(page, 'Sorties')).toContainText('lun. 21 déc.');
  await expect(stepRow(page, 'Sorties')).toContainText('reporté 3×');

  await page.reload();
  await expect(steps(page)).toHaveCount(4);
  await expect(page.getByRole('checkbox', { name: 'Acheter des chaussures' })).toBeChecked();
  await expect(stepRow(page, 'Sorties')).toContainText('2 / 3');
  await expect(field(page, 'Plus longue sortie : valeur')).toHaveValue('4,5');
  await expect(page.getByRole('radio', { name: 'Commencé' })).toBeChecked();

  // Reorder from the details sheet.
  await button(page, 'Détails de Inscription').tap();
  await page.getByTestId('step-sheet').getByRole('button', { name: 'Monter' }).tap();
  await page.getByTestId('step-sheet').getByRole('button', { name: 'Fermer' }).last().tap();
  await expect(steps(page).nth(2)).toContainText('Inscription');

  // Plan → Objectifs: the card sums it up.
  await page.goto('plan?tab=goals');
  const card = page.getByTestId('goal-card');
  await expect(card).toContainText('1 étape sur 4');
  await expect(card).toContainText('Prochaine : Sorties · lun. 21 déc.');
});

test('several steps at once, one per line, folded away until asked', async ({ page }) => {
  await page.goto('plan?tab=goals');
  await button(page, 'Nouvel objectif').tap();
  await field(page, 'Titre').fill('Déménager');
  await button(page, 'Créer').tap();
  await expect(lines(page)).toBeFocused();
  await button(page, 'Ajouter des étapes').tap();
  await expect(lines(page)).toHaveCount(0);
  await button(page, 'Ajouter des étapes').tap();

  await expect(button(page, 'Ajouter (0)')).toBeDisabled();
  await lines(page).fill('Cartons, scotch et feutres');
  await lines(page).press('Enter');
  await lines(page).pressSequentially('\n  Camion  ');
  await expect(steps(page)).toHaveCount(0);
  await button(page, 'Ajouter (2)').tap();
  await expect(steps(page)).toHaveCount(2);
  await expect(steps(page).first()).toContainText('Cartons, scotch et feutres');
  await expect(steps(page).nth(1)).toContainText('Camion');

  await button(page, 'Paliers').tap();
  await field(page, 'Paliers, un par ligne').fill('Demandé, en attente\n\nReçu');
  await lines(page).fill('Internet\nÉlectricité');
  await button(page, 'Ajouter (2)').tap();
  await expect(steps(page)).toHaveCount(4);
  await expect(page.getByRole('radio', { name: 'Demandé, en attente' })).toHaveCount(2);

  // Sharing needs the account.
  await button(page, 'Options de Déménager').tap();
  await expect(page.getByText('Connectez-vous pour partager cet objectif.')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Partager avec le cercle' })).toHaveCount(0);
});

test('steps due today show on Today, and a done goal folds away', async ({ page }) => {
  await page.goto('plan?tab=goals');
  await button(page, 'Partir d’un exemple').tap();
  await expect(page.getByRole('heading', { name: 'Préparer les vacances' })).toBeVisible();
  await expect(steps(page)).toHaveCount(4);

  await button(page, 'Détails de Réserver le logement').tap();
  await page.getByTestId('step-sheet').getByLabel('Pour le', { exact: true }).fill('2026-12-15');
  await page.getByTestId('step-sheet').getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(stepRow(page, 'Réserver le logement')).toContainText('en retard');

  await page.goto('./');
  await expect(page.getByTestId('today-steps')).toContainText('Réserver le logement');
  await expect(page.getByTestId('today-steps')).toContainText('en retard');
  await page.getByTestId('today-steps').getByRole('link').first().tap();
  await expect(page.getByRole('heading', { name: 'Préparer les vacances' })).toBeVisible();

  // Pick a date, then "someday" clears it.
  const sheet = page.getByTestId('postpone-sheet');
  await button(page, 'Reporter « Réserver le logement »').tap();
  await sheet.getByRole('button', { name: 'Choisir une date' }).tap();
  await sheet.getByLabel('Pour le', { exact: true }).fill('2026-12-31');
  await sheet.getByRole('button', { name: 'OK' }).tap();
  await expect(stepRow(page, 'Réserver le logement')).toContainText('jeu. 31 déc.');
  await button(page, 'Reporter « Réserver le logement »').tap();
  await sheet.getByRole('button', { name: /^Un jour/ }).tap();
  await expect(stepRow(page, 'Réserver le logement')).not.toContainText('déc.');
  await expect(button(page, 'Reporter « Réserver le logement »')).toHaveCount(0);

  await button(page, 'Options de Préparer les vacances').tap();
  await button(page, 'Marquer comme terminé').tap();
  await page.goto('plan?tab=goals');
  await expect(page.getByTestId('goal-card')).toHaveCount(0);
  await button(page, 'Terminés (1)').tap();
  await expect(page.getByTestId('goal-card')).toContainText('Préparer les vacances');
  await page.goto('./');
  await expect(page.getByTestId('today-steps')).toHaveCount(0);
});

test('quick add opens a new goal ready to type', async ({ page }) => {
  await page.goto('stock');
  await button(page, 'Ajout rapide').tap();
  await page.getByTestId('quick-add').getByRole('button', { name: "Plus d’ajouts" }).tap();
  await page.getByTestId('quick-add').getByRole('button', { name: 'Objectif', exact: true }).tap();
  await expect(page).toHaveURL(/\/plan\?tab=goals&add=1$/);
  await expect(field(page, 'Titre')).toBeFocused();
  await expect(button(page, 'Objectifs')).toHaveAttribute('aria-pressed', 'true');
  // Another segment drops the new-goal form from the address.
  await button(page, 'Listes').tap();
  await expect(page).toHaveURL(/\/plan\?tab=lists$/);
});
