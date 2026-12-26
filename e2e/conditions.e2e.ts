import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

// PR14a (R042): allergy, ADHD, Parkinson's and Alzheimer's, and the specialists they bring.

const NEW_FR = ['Allergie', 'TDAH', 'Parkinson', 'Alzheimer'];
const NEW_EN = ['Allergy', 'ADHD', "Parkinson's", "Alzheimer's"];

const noCare = (page: Page) =>
  page.addInitScript(() => {
    if (localStorage.getItem('care-seeded')) return;
    localStorage.setItem('care-seeded', '1');
    localStorage.setItem('remeed-care', JSON.stringify({ state: { care: null, tracks: [] }, version: 0 }));
  });

/** Condition chips whose words are cut short or that leave the window. */
const cutChips = (page: Page) =>
  page.getByTestId('conditions').evaluate((box) =>
    [...box.querySelectorAll<HTMLElement>('[role="button"]')].flatMap((chip) => {
      const r = chip.getBoundingClientRect();
      const words = [...chip.querySelectorAll<HTMLElement>('div')].filter((d) => [...d.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()));
      const clipped = words.some((d) => d.scrollWidth > d.clientWidth + 1);
      return clipped || r.right > window.innerWidth + 1 || r.left < -1 ? [chip.getAttribute('aria-label') ?? '?'] : [];
    }),
  );

for (const [what, width, height, larger] of [['at 360 px with the largest text', 360, 740, true], ['on a 360 px phone zoomed to 200 %', 180, 400, false]] as const) {
  test(`the newer conditions are offered, and whole ${what}`, async ({ page }) => {
    await noCare(page);
    if (larger) await page.addInitScript(() => localStorage.setItem('remeed-text-size', 'larger'));
    await page.setViewportSize({ width, height });
    await page.goto('settings/care');
    const chips = page.getByTestId('conditions');
    for (const name of NEW_FR) await expect(chips.getByRole('button', { name, exact: true })).toBeVisible();
    await expect(chips.getByRole('button')).toHaveCount(20);
    await expect.poll(() => cutChips(page)).toEqual([]);
  });
}

test('Parkinson brings the neurologist, physio and speech therapist to the appointment form, and takes them away again', async ({ page }) => {
  await noCare(page);
  await page.goto('reminder?kind=appointment');
  await expect(button(page, 'Psychologue')).toBeVisible();
  await expect(button(page, 'Neurologue')).toHaveCount(0);

  await page.goto('settings/care');
  await page.getByTestId('conditions').getByRole('button', { name: 'Parkinson', exact: true }).tap();
  await expect(page.getByTestId('conditions').getByRole('button', { name: 'Parkinson', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('reminder?kind=appointment');
  for (const name of ['Neurologue', 'Kinésithérapeute', 'Orthophoniste']) await expect(button(page, name)).toHaveCount(1);
  await button(page, 'Neurologue').tap();
  await expect(page.getByRole('textbox', { name: 'Consultation' })).toHaveValue('Neurologue');

  // The yearly neurologist visit is offered once on Plan.
  await page.goto('plan');
  await expect(page.getByText('Neurologue', { exact: true })).toHaveCount(1);

  // An appointment booked from the shortcut, then the condition taken away: the appointment stays.
  await page.goto('reminder?kind=appointment');
  await button(page, 'Neurologue').tap();
  await button(page, 'Enregistrer').tap();
  await expect(page).not.toHaveURL(/reminder/);

  await page.goto('settings/care');
  await page.getByTestId('conditions').getByRole('button', { name: 'Parkinson', exact: true }).tap();
  await expect(page.getByTestId('conditions').getByRole('button', { name: 'Parkinson', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.goto('reminder?kind=appointment');
  await expect(button(page, 'Psychologue')).toBeVisible();
  await expect(button(page, 'Neurologue')).toHaveCount(0);
  await page.goto('plan');
  await expect(page.getByText('Neurologue', { exact: true })).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('remeed-reminders') ?? '{}').state?.reminders?.filter((r: { title: string }) => r.title === 'Neurologue').length)).toBe(1);
});

test.describe('in English', () => {
  test.use({ locale: 'en-US' });
  test('the newer conditions and their specialists are named in English', async ({ page }) => {
    await noCare(page);
    await page.goto('settings/care');
    const chips = page.getByTestId('conditions');
    for (const name of NEW_EN) await expect(chips.getByRole('button', { name, exact: true })).toBeVisible();
    await chips.getByRole('button', { name: 'ADHD', exact: true }).tap();
    await page.goto('reminder?kind=appointment');
    for (const name of ['Child psychiatrist', 'Paediatrician']) await expect(button(page, name)).toBeVisible();
  });
});
