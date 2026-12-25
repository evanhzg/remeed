import { button, expect, field, tab, test } from './fixtures';

test.use({ guest: true });

test('without an account: Plan and Stock only, the + adds, and signing in has its name', async ({ page }) => {
  await page.goto('./');
  // Today isn't for guests: Plan instead.
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
  const bar = page.getByRole('tablist');
  await expect(bar.getByRole('tab')).toHaveCount(3);
  await expect(tab(page, 'Stock')).toBeVisible();
  await expect(tab(page, "Aujourd'hui")).toHaveCount(0);
  await expect(tab(page, 'Suivi')).toBeVisible();
  // R036: the big button adds what a guest has, and nothing that needs an account.
  await page.getByRole('button', { name: 'Ajout rapide' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Ajouter' });
  await expect(sheet.getByRole('button', { name: 'Article de stock' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Rappel' })).toBeVisible();
  for (const name of ['Glycémie', 'Insuline', 'Repas · glucides']) await expect(sheet.getByRole('button', { name })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Point du jour' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Article de stock' }).tap();
  await expect(page).toHaveURL(/\/add$/);
  await page.goto('plan');
  await tab(page, 'Stock').tap();
  await expect(page.getByRole('heading', { name: 'Stock' })).toBeVisible();
  // A link to what needs an account lands on Plan.
  await page.goto('check');
  await expect(page).toHaveURL(/\/plan$/);
  await button(page, 'Connexion').tap();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(page.getByRole('textbox', { name: 'E-mail', exact: true })).toBeVisible();
});

// R037: the glucose and meal log work without an account, on this phone only.
test('without an account: a glucose value and a meal are noted, and said to stay on the phone', async ({ page }) => {
  await page.goto('log?focus=glucose');
  await expect(page.getByTestId('local-only')).toContainText('Gardé sur ce téléphone seulement');
  await field(page, /^Glycémie/).fill('112');
  await button(page, 'Enregistrer').tap();
  await page.goto('follow?view=journal');
  await expect(page.getByTestId('local-only')).toContainText('Un compte ajoute la synchronisation et le partage');
  await expect(page.getByTestId('journal-day')).toBeVisible();
  await page.goto('meals');
  await expect(page).toHaveURL(/\/meals$/);
  await expect(page.getByTestId('local-only')).toBeVisible();
  await page.goto('follow?view=tools');
  await expect(page.getByTestId('follow-tools')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Semaine/ })).toHaveCount(0);
});

// #118 for guests: a very low reading gets the hypo card, the escalation, and the recheck where they can see it.
test('without an account: a low gets the hypo card, the emergency numbers, and the recheck on Plan and Follow', async ({ page }) => {
  await page.goto('plan');
  await page.goto('log?focus=glucose');
  await field(page, /^Glycémie/).fill('48');
  await button(page, 'Enregistrer').tap();
  await expect(page.getByText('15 g de sucre rapide', { exact: false }).first()).toBeVisible();
  await expect(page.getByTestId('escalation')).toContainText('glucagon');
  await expect(button(page, 'Appeler le 15')).toBeVisible();
  await button(page, 'OK').tap();
  const recheck = page.getByText(/^Recontrôle dans \d+:\d\d$/);
  await page.goto('plan');
  await expect(recheck).toBeVisible();
  await page.goto('follow');
  await expect(recheck).toBeVisible();
});

test('without an account: "Erase all data" erases the glucose and meals noted', async ({ page }) => {
  await page.goto('plan');
  await page.evaluate(() => {
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: [{ id: 'g1', kind: 'glucose', value: 112, at: '2026-12-20T08:00:00.000Z', note: 'invité glycémie' }] }, version: 0 }));
    localStorage.setItem('remeed-meals', JSON.stringify({ state: { foods: [{ id: 'f1', name: 'Pain invité', carbs: 25 }], meals: [] }, version: 0 }));
  });
  await page.goto('settings/data');
  page.on('dialog', (d) => void d.accept());
  await button(page, 'Effacer toutes les données').tap();
  // The app reloads once erased: a read in the middle of that says nothing.
  await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage)).catch(() => 'invité')).not.toContain('invité');
});

test('without an account: the circle says what sharing is and offers to sign in', async ({ page }) => {
  await page.goto('circle');
  await expect(page.getByText('Avec un compte, vous invitez un proche')).toBeVisible();
  await button(page, 'Créer un compte ou se connecter').tap();
  await expect(page).toHaveURL(/\/settings\/account$/);
});

test('without an account: Réglages lists only what the app has', async ({ page }) => {
  await page.goto('settings');
  const menu = page.getByTestId('settings-menu');
  await expect(menu.getByRole('link', { name: /^Ma santé/ })).toBeVisible();
  for (const name of [/^Page Aujourd/, /^Navigation/, /^Notifications/, /^Widget/, /^Capteur/]) await expect(menu.getByRole('link', { name })).toHaveCount(0);
  await expect(page.getByTestId('settings-guest')).toContainText('Avec un compte');
  await page.goto('settings/nav');
  await expect(page.getByTestId('nav-settings')).toHaveCount(0);
  await expect(button(page, 'Se connecter')).toBeVisible();
  // Nor by a saved link to a section the menu hides.
  for (const section of ['push', 'sensor', 'widget']) {
    await page.goto(`settings/${section}`);
    await expect(button(page, 'Se connecter')).toBeVisible();
    await expect(page.getByText('Avec un compte', { exact: false }).first()).toBeVisible();
  }
});

test('without an account: remeed design leads to what meeds are, without a count', async ({ page }) => {
  await page.goto('settings');
  await expect(page.getByTestId('settings-design')).toBeVisible();
  await expect(page.getByTestId('settings-meeds')).toHaveCount(0);
  await page.goto('design');
  await page.getByTestId('meeds-link').tap();
  await expect(page).toHaveURL(/\/meeds$/);
  await expect(page.getByTestId('meeds-how')).toBeVisible();
});

test.describe('the welcome tour', () => {
  test.use({ skipSetup: false });
  test('asks to sign in, and without an account ends on Plan', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    await expect(page).toHaveURL(/\/welcome$/);
    await button(page, "C'est parti").tap();
    for (let i = 0; i < 12; i++) {
      if (await page.getByRole('heading', { name: 'Votre compte' }).isVisible()) break;
      await button(page, 'Suivant').tap();
    }
    await expect(page.getByRole('heading', { name: 'Votre compte' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'E-mail', exact: true })).toBeVisible();
    await expect(button(page, 'Se connecter')).toBeVisible();
    await expect(button(page, 'Créer mon compte')).toBeVisible();
    await button(page, 'Continuer sans compte').tap();
    // No bar to choose without an account: straight to the end.
    await expect(page.getByRole('heading', { name: "Qu'est-ce qui compte le plus pour vous ?" })).toHaveCount(0);
    await button(page, 'Commencer').tap();
    await expect(page).toHaveURL(/\/plan$/);
  });

  test('the first screen says why remeed, and takes someone with an account to it', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('tour-proofs')).toContainText('Gratuit');
    await expect(page.getByTestId('tour-proofs')).toContainText('hors ligne');
    await expect(page.getByTestId('tour-proofs')).toContainText('vos données restent sur cet appareil');
    await button(page, "J'ai déjà un compte").tap();
    await expect(field(page, 'E-mail')).toBeVisible();
  });

  test('someone invited is given a place for the invitation', async ({ page }) => {
    await page.goto('./');
    await button(page, 'J’ai été invité·e').tap();
    await expect(page).toHaveURL(/\/join$/);
    await field(page, 'Lien d’invitation').fill('bonjour');
    await button(page, 'Continuer').tap();
    await expect(page.getByTestId('paste-bad')).toBeVisible();
    // The join page asks the server who invites: not what this test is about.
    await page.route(/supabase\.(co|in)\/functions\/v1\/circle/, (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ owner_name: 'Ana', scopes: ['stock'], role: 'viewer' }) }));
    await field(page, 'Lien d’invitation').fill(`Rejoins-moi : https://remeed.fr/join?code=${'a'.repeat(32)}`);
    await button(page, 'Continuer').tap();
    await expect(page).toHaveURL(/\/join\?code=a{32}$/);
    await expect(page.getByText('Ana vous invite dans son cercle.')).toBeVisible();
  });

  // The smallest phone the testers used.
  test('on a small phone, "Créer mon compte" shows without scrolling', async ({ page }) => {
    // As in production: Google and passkeys above the e-mail form.
    await page.route(/supabase\.(co|in)\/auth\/v1\/settings/, (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ external: { google: true }, passkeys_enabled: true }) }));
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('./');
    await button(page, "J'ai déjà un compte").tap();
    await expect(button(page, 'Créer mon compte')).toBeInViewport({ ratio: 1 });
  });

  test('the tour says that reminders only ring with an account', async ({ page }) => {
    await page.goto('welcome?at=reminders');
    await expect(page.getByTestId('tour-account-only')).toContainText('Pour sonner, il faut un compte');
  });

  test('a link opened on a first visit is where the tour ends', async ({ page }) => {
    await page.goto('plan?tab=lists');
    await expect(page).toHaveURL(/\/welcome$/);
    await button(page, 'Passer').tap();
    await expect(page).toHaveURL(/\/plan\?tab=lists$/);
  });

  // R028: skipping leaves the health question unanswered, not answered "no".
  test('after skipping the welcome, every kind of supply is offered', async ({ page }) => {
    await page.goto('./');
    await button(page, 'Passer').tap();
    await expect(page).toHaveURL(/\/plan$/);
    await page.goto('add');
    for (const name of [/Insuline/, /Capteur/, /Cathéter/]) await expect(page.getByRole('button', { name }).first()).toBeVisible();
    await button(page, 'Un type manque ? Dire avec quoi vous vivez').tap();
    await expect(page).toHaveURL(/\/settings\/care$/);
  });
});
