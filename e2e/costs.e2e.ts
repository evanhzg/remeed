import { expect, test } from './fixtures';

const year = new Date().getFullYear();
const t = (s: string) => s.replace(/\u202f|\u00a0/g, ' ');

test('costs and refunds: add, mark what came in, totals of the year, edit, delete and undo, export', async ({ page }) => {
  await page.addInitScript((y) => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    // One from two months ago, still waiting for the mutuelle: worth checking.
    const d = new Date();
    d.setDate(d.getDate() - 60);
    const day = d.getFullYear() === y ? `${y}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : `${y}-01-01`;
    localStorage.setItem('remeed-costs', JSON.stringify({ state: { costs: [{ id: 'old', day, what: 'Ophtalmologue', kind: 'visit', paid: 6000, secu: 3000, secuOk: true, mut: 2000 }] }, version: 0 }));
  }, year);
  await page.goto('follow?view=tools');
  await page.getByRole('button', { name: 'Frais et remboursements' }).tap();
  await expect(page).toHaveURL(/\/costs$/);

  await page.getByRole('button', { name: 'Ajouter une dépense' }).tap();
  const form = page.getByTestId('cost-form');
  await form.getByLabel('Quoi').fill('Diabétologue');
  await form.getByLabel('Payé (€)').fill('50');
  await form.getByLabel("Attendu de l'Assurance Maladie (€)").fill('35,5');
  await form.getByLabel('Attendu de la mutuelle (€)').fill('abc');
  await expect(form.getByRole('alert')).toContainText('Montant non compris');
  await form.getByLabel('Attendu de la mutuelle (€)').fill('14,50');
  await form.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(form).toHaveCount(0);

  const totals = page.getByTestId('cost-totals');
  await expect.poll(async () => t(await totals.innerText())).toContain('110,00 €');
  await expect(page.getByTestId('cost-awaited')).toContainText(/70,00/);
  await expect(page.getByTestId('cost-refunded')).toContainText(/30,00/);
  await expect(page.getByTestId('cost-late')).toContainText('1 remboursement attendu depuis plus d');

  await page.getByRole('switch', { name: /Assurance Maladie 35,50.*attendu/ }).tap();
  await expect(page.getByTestId('cost-refunded')).toContainText(/65,50/);
  await expect(page.getByTestId('cost-awaited')).toContainText(/34,50/);
  await expect(page.getByTestId('cost-left')).toContainText(/10,00/);

  // Changing the amount: no longer the refund that came in.
  await page.getByRole('button', { name: 'Modifier la dépense: Diabétologue' }).tap();
  await form.getByLabel("Attendu de l'Assurance Maladie (€)").fill('36');
  await form.getByRole('button', { name: 'Enregistrer' }).tap();
  await expect(page.getByTestId('cost-refunded')).toContainText(/30,00/);

  await page.getByRole('button', { name: 'Modifier la dépense: Diabétologue' }).tap();
  await form.getByRole('button', { name: 'Supprimer' }).tap();
  await expect(page.getByTestId('cost-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Annuler' }).tap();
  await expect(page.getByTestId('cost-row')).toHaveCount(2);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: "Exporter l'année (tableur)" }).tap();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`remeed-frais-${year}.csv`);
  const text = await (await file.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  expect(text).toContain('Date;Quoi;Type;Payé;Assurance Maladie;Reçu;Mutuelle;Reçu');
  expect(text).toContain(';Diabétologue;Consultation;50,00;36,00;0;14,50;0');
});
