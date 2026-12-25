import { expect, tab, test } from './fixtures';

// A branch's own preview on dev.remeed.fr, at /b/<branch>/ (.github/workflows/preview-branch.yml):
// built with PREVIEW_BASE and served from that folder (E2E_BASE, e2e/serve.mjs), as ci-deploy.yml
// does. The app, its links, its manifest and its service worker all stay in the folder.
const BASE = (process.env.E2E_BASE ?? '').replace(/\/+$/, '');

test.describe('a branch site', () => {
  test.beforeEach(() => test.skip(!BASE, 'not built for a folder (E2E_BASE)'));

  test('opens a page from its address, keeps it on reload, and its links stay in the folder', async ({ page }) => {
    await page.goto('./plan');
    await expect(tab(page, 'Plan')).toHaveAttribute('aria-selected', 'true');
    expect(new URL(page.url()).pathname).toBe(`${BASE}/plan`);
    await page.reload();
    await expect(tab(page, 'Plan')).toHaveAttribute('aria-selected', 'true');
    await tab(page, 'Stock').tap();
    await expect(page).toHaveURL(new RegExp(`${BASE}/stock$`));
    await tab(page, "Aujourd'hui").tap();
    await expect(page).toHaveURL(new RegExp(`${BASE}/?$`));
  });

  test('its manifest is an app of its own, in the folder', async ({ page }) => {
    await page.goto('./');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBe(`${BASE}/manifest.webmanifest`);
    const m = await (await page.request.get(href!)).json();
    expect({ id: m.id, start_url: m.start_url, scope: m.scope }).toEqual({ id: `${BASE}/`, start_url: `${BASE}/`, scope: `${BASE}/` });
    const urls = [...m.icons.map((i: { src: string }) => i.src), ...m.shortcuts.map((s: { url: string }) => s.url)];
    expect(urls.filter((u: string) => !u.startsWith(`${BASE}/`))).toEqual([]);
    for (const icon of m.icons) expect((await page.request.get(icon.src)).ok()).toBe(true);
  });

  test.describe('with its service worker', () => {
    // Chromium only: Playwright's WebKit can't be trusted with service workers (they freeze it).
    test.use({ serviceWorkers: 'allow' });
    test.beforeEach(({ browserName }) => test.skip(browserName !== 'chromium', 'service workers: Chromium only'));

    test('its worker covers the folder only, caches in its own name, and opens a page offline', async ({ page, context }) => {
      await page.goto('./');
      await expect(tab(page, "Aujourd'hui")).toBeVisible();
      const sw = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        return { scope: reg.scope, script: reg.active?.scriptURL };
      });
      const origin = new URL(page.url()).origin;
      expect(sw).toEqual({ scope: `${origin}${BASE}/`, script: `${origin}${BASE}/sw.js` });
      // The root's worker would be the one for /, not this one.
      expect(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration('/')))).toBe(false);
      // Installed: every precached file was there. Its caches carry its folder in their name.
      const keys = await page.evaluate(() => caches.keys());
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.filter((k) => !k.startsWith(`remeed-${BASE.slice(1)}/`))).toEqual([]);
      await page.reload();
      await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      // The shell comes from the cache: a page of the folder, by its address, with no network.
      await context.setOffline(true);
      await page.goto('./stock');
      await expect(tab(page, 'Stock')).toHaveAttribute('aria-selected', 'true');
      await context.setOffline(false);
    });
  });
});
