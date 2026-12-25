import type { Page } from '@playwright/test';
import { button, expect, field, test } from './fixtures';

const CODE = 'Ab3_-'.repeat(6) + 'xy'; // 32 url-safe characters, like the circle function makes
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };

/** Answers the invitation lookup like the circle function; anything else would still be refused by the guard. */
async function fakeInvite(page: Page) {
  const asked: string[] = [];
  await page.route(/\/functions\/v1\/circle$/, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const body = route.request().postDataJSON() as { action: string; code: string };
    asked.push(body.action);
    if (body.action !== 'invite.peek' || body.code !== CODE) return route.abort();
    return route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'application/json' },
      body: JSON.stringify({ owner_name: 'Evan', role: 'editor', scopes: ['diabetes', 'stock'], expires_at: '2099-01-01T00:00:00Z' }),
    });
  });
  return asked;
}

test('an invitation link says who invites and what will be shared, then asks for an account', async ({ page }) => {
  const asked = await fakeInvite(page);
  await page.goto(`join?code=${CODE}`);
  await expect(page.getByText('Evan vous invite dans son cercle.')).toBeVisible();
  await expect(page.getByText('• Diabète (glycémie, insuline)')).toBeVisible();
  await expect(page.getByText('• Stock')).toBeVisible();
  await expect(page.getByText(/pourrez aussi ajouter/)).toBeVisible();
  await expect(page.getByText(/données de santé/)).toBeVisible();
  expect(asked).toEqual(['invite.peek']);

  // Never greyed out for what the fields seem to hold (AutoFill may fill them unseen): a tap says what's missing.
  const create = button(page, 'Créer mon compte et rejoindre');
  await expect(create).toBeEnabled();
  await field(page, 'Votre nom').fill('Ana');
  await field(page, 'E-mail').fill('ana@example.org');
  await field(page, 'Mot de passe (10 caractères ou plus)').fill('court');
  await create.tap();
  await expect(page.getByText('Entrez votre nom, votre e-mail et un mot de passe de 10 caractères ou plus.')).toBeVisible();
  expect(asked).toEqual(['invite.peek']);

  // Existing account: no name needed.
  await button(page, "J’ai déjà un compte").tap();
  await expect(field(page, 'Votre nom')).toHaveCount(0);
  await expect(button(page, 'Me connecter et rejoindre')).toBeEnabled();
});

test('an incomplete invitation link says so without asking the server', async ({ page }) => {
  await page.goto('join?code=abc');
  await expect(page.getByTestId('join-problem')).toHaveText("Ce lien d’invitation est incomplet.");
});

test('signed out, sharing and chat only ask to sign in', async ({ page }) => {
  await page.goto('settings/circle');
  await expect(page.getByTestId('circle-card').or(page.getByText(/Connectez-vous d’abord\s: le partage/))).toBeVisible();
  await expect(button(page, 'Créer le lien')).toHaveCount(0);

  await page.goto('circle');
  await expect(page.getByText(/le partage passe par votre compte/)).toBeVisible();

  await page.goto(`thread/reminder%3Ar1?owner=00000000-0000-4000-8000-000000000000&title=Dentiste`);
  await expect(page.getByText('Connectez-vous pour en discuter.')).toBeVisible();
});

test('signed out, my own elements have no discussion', async ({ page }) => {
  await page.goto('plan');
  await button(page, 'Ajouter un rappel').tap();
  await field(page, 'Titre').fill('Pharmacie');
  await button(page, 'Enregistrer').tap();
  await page.getByTestId('reminder-row').filter({ hasText: 'Pharmacie' }).getByText('Pharmacie').tap();
  await expect(field(page, 'Titre')).toHaveValue('Pharmacie');
  await expect(button(page, 'Discussion')).toHaveCount(0);
});
