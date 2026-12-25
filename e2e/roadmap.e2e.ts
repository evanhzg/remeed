import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { button, expect, test } from './fixtures';
import snapshot from '../dev/roadmap-snapshot.json' with { type: 'json' };

// The roadmap is in preview builds only (metro.config.js). The same spec checks both: the usual
// build has no trace of it; a build made with PREVIEW set (ci-deploy.yml does one) has it.
const DIST = join(__dirname, '..', 'dist');
const preview = () => readFileSync(join(DIST, 'index.html'), 'utf8').includes('content="remeed dev"');

test.describe('the real app', () => {
  test.beforeEach(() => test.skip(preview(), 'a preview build'));

  test('has no trace of the roadmap', async ({ page }) => {
    const files = readdirSync(DIST, { recursive: true }).map(String).filter((f) => /\.(js|html|json)$/.test(f) && !f.startsWith('medicines'));
    expect(files.filter((f) => /roadmap|\/_live\/|remeed-dev-ticks/i.test(readFileSync(join(DIST, f), 'utf8')))).toEqual([]);
    await page.goto('./settings');
    await expect(page.getByTestId('settings-menu')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Roadmap' })).toHaveCount(0);
  });
});

test.describe('a preview build', () => {
  test.beforeEach(() => test.skip(!preview(), 'not a preview build'));

  const live = {
    ...snapshot,
    generatedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    waiting: ['Try the live file'],
    active: [{ key: 'x', title: 'A card under way', stage: 'waiting', findings: [{ id: 'R1', title: 'One', severity: 'low' }] }],
    somethingNew: true,
  };

  test('shows the live file, from Réglages', async ({ page }) => {
    await page.route('**/_live/roadmap.json', (r) => r.fulfill({ json: live }));
    await page.goto('./settings');
    await page.getByRole('link', { name: 'Roadmap' }).click();
    await expect(page.getByTestId('roadmap-waiting')).toContainText('Try the live file');
    await expect(page.getByTestId('roadmap-age')).toHaveText('Mis à jour il y a 5 min');
    await expect(page.getByTestId('roadmap-totals')).toContainText(`${live.totals.live}/${live.totals.prs}`);
    // Each findings fold says which item it opens (the bundled copy has none: the live file's).
    await expect(page.getByRole('button', { name: '1 constat, A card under way' })).toBeVisible();
    const done = page.getByRole('button', { name: /✓ \d+ livré/ }).first();
    await expect(done).toHaveAttribute('aria-expanded', 'false');
    await done.click();
    await expect(done).toHaveAttribute('aria-expanded', 'true');
  });

  test('shows the bundled copy when the live file is missing, and reads it again', async ({ page }) => {
    // e2e/serve.mjs, like the server, answers a missing file with the app's page.
    await page.goto('./roadmap');
    await expect(page.getByTestId('roadmap-age')).toContainText('Copie hors ligne du');
    // Still missing: the tap is answered all the same.
    await button(page, 'Actualiser').click();
    await expect(page.getByTestId('roadmap-age')).toHaveText('Actualisation…');
    await expect(page.getByTestId('roadmap-age')).toContainText('Copie hors ligne du');
    await page.route('**/_live/roadmap.json', (r) => r.fulfill({ json: live }));
    await button(page, 'Actualiser').click();
    await expect(page.getByTestId('roadmap-age')).toContainText('Mis à jour');
  });

  test('reads the live file again when the page is pulled down', async ({ page }) => {
    await page.goto('./roadmap');
    await expect(page.getByTestId('roadmap-age')).toContainText('Copie hors ligne du');
    await page.route('**/_live/roadmap.json', (r) => r.fulfill({ json: live }));
    await page.getByTestId('roadmap-waiting').evaluate((el) => {
      const at = (clientY: number) => [new Touch({ identifier: 1, target: el, clientX: 100, clientY })];
      el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: at(100), changedTouches: at(100) }));
      el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: at(260) }));
    });
    await expect(page.getByTestId('roadmap-age')).toContainText('Mis à jour');
  });

  test('keeps the ticks of a test across a reload, until reset', async ({ page }) => {
    await page.goto('./roadmap');
    await button(page, 'À tester').click();
    const first = page.getByRole('checkbox').first();
    await expect(first).not.toBeChecked();
    await first.click();
    await expect(first).toBeChecked();
    await page.reload();
    await button(page, 'À tester').click();
    await expect(first).toBeChecked();
    await button(page, 'Réinitialiser').click();
    await expect(first).not.toBeChecked();
    await first.press(' ');
    await expect(first).toBeChecked();
  });

  test.describe('without an account', () => {
    test.use({ guest: true });

    test('is still readable', async ({ page }) => {
      await page.goto('./roadmap');
      await expect(page.getByTestId('roadmap-waiting')).toBeVisible();
      await expect(page).toHaveURL(/\/roadmap$/);
    });
  });
});
