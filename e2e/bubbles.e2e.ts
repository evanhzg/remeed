import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

// Today's side bubbles: each opens its page over the whole screen, and goes back where it came from. Made-up data.

const pouch = (id: string, name: string, have: number) => ({ id, name, lines: [{ id: `${id}l`, itemId: 'set', name: 'Cathéters', want: 2, have }], createdAt: 1, updatedAt: 1 });
async function seed(page: Page, pouches: object[] = []) {
  await page.clock.install({ time: new Date('2027-01-12T13:20:00Z') });
  await page.addInitScript((p) => {
    if (localStorage.getItem('bubbles-seeded')) return;
    localStorage.setItem('bubbles-seeded', '1');
    const put = (k: string, state: object, version = 0) => localStorage.setItem(k, JSON.stringify({ state, version }));
    put('remeed-modes', { modes: { sick: { since: '2027-01-12', every: 3 }, trips: [], plan: '' } });
    put('remeed-v1', { items: [{ id: 'set', name: 'Cathéters', icon: 'cube', unit: 'u', qty: 9, minQty: 1, leadDays: 7, createdAt: 1, type: 'supply' }], moves: [] }, 2);
    if (p.length) put('remeed-pouches', { pouches: p });
  }, pouches);
}
/** Where Today is scrolled to. */
const scrolled = (page: Page) => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight && d.querySelector('[data-testid="glucose-panel"]')).map((d) => d.scrollTop)));
const scrollTo = (page: Page, top: number) => page.evaluate((y) => [...document.querySelectorAll('div')].filter((d) => d.querySelector('[data-testid="glucose-panel"]')).forEach((d) => (d.scrollTop = y)), top);

test('a bubble opens over the whole screen, holds Today still, and closes by ×, Escape and back', async ({ page }) => {
  // Small enough for the page to scroll.
  await page.setViewportSize({ width: 360, height: 560 });
  await seed(page);
  await page.goto('./');
  const bubble = page.getByTestId('bubble-sick');
  await expect(bubble).toBeVisible();
  // It stays while the page scrolls.
  await scrollTo(page, 120);
  await expect.poll(() => scrolled(page)).toBe(120);
  await expect(bubble).toBeInViewport();

  const closes = [() => button(page, 'Fermer').tap(), () => page.keyboard.press('Escape'), () => page.goBack()];
  for (const close of closes) {
    await bubble.tap();
    await expect(page).toHaveURL(/\/sick$/);
    await expect(page.getByTestId('sick-mode')).toBeVisible();
    // The whole screen: no tab bar, and Today is no longer drawn behind, so nothing there can scroll.
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.getByTestId('glucose-panel')).toBeHidden();
    await expect(page.getByTestId('stretched')).toHaveCount(0);
    await close();
    await expect(page).not.toHaveURL(/sick/);
    await expect(page.getByTestId('drop')).toHaveCount(0);
    await expect(page.getByRole('tablist')).toBeVisible();
    // The bubble is back in its place, and nothing is left over the page.
    await expect(page.getByTestId('stretched')).toHaveCount(0);
    await expect(bubble).toHaveCSS('opacity', '1');
    // Where it was left.
    await expect.poll(() => scrolled(page)).toBe(120);
  }
});

test('closing goes back into the bubble once: the page never shows again, and the bar comes back with it', async ({ page }) => {
  await seed(page);
  await page.goto('./');
  await page.getByTestId('bubble-sick').tap();
  await expect(page.getByTestId('sick-mode')).toBeVisible();
  await expect(page.getByTestId('stretched')).toHaveCount(0);
  // It fades in first.
  await expect(page.getByTestId('drop')).toHaveCSS('opacity', '1');
  await page.evaluate(() => {
    const seen: { page: number; bar: boolean }[] = [];
    Object.assign(window, { seen });
    const look = () => {
      const drop = document.querySelector('[data-testid="drop"]');
      seen.push({ page: drop ? +getComputedStyle(drop).opacity : 0, bar: !!document.querySelector('[role="tablist"]') });
      requestAnimationFrame(look);
    };
    look();
  });
  await button(page, 'Fermer').tap();
  await expect(page.getByTestId('drop')).toHaveCount(0);
  await expect(page.getByTestId('stretched')).toHaveCount(0);
  const seen = await page.evaluate(() => (window as unknown as { seen: { page: number; bar: boolean }[] }).seen);
  const gone = seen.findIndex((f) => f.page < 0.05);
  expect(gone).toBeGreaterThan(0);
  expect(Math.max(...seen.slice(gone).map((f) => f.page))).toBeLessThan(0.05);
  const bar = seen.findIndex((f) => f.bar);
  expect(bar).toBeGreaterThan(-1);
  expect(seen.slice(bar).every((f) => f.bar)).toBe(true);
});

test('a page opened from the panel closes back to it', async ({ page }) => {
  await seed(page);
  await page.goto('./');
  await page.getByTestId('bubble-sick').tap();
  await button(page, "Ma carte d'urgence").or(page.getByRole('button', { name: /urgence/ })).first().tap();
  await expect(page).toHaveURL(/emergency/);
  await page.goBack();
  await expect(page.getByTestId('sick-mode')).toBeVisible();
  await button(page, 'Fermer').tap();
  await expect(page.getByTestId('drop')).toHaveCount(0);
  await expect(page.getByTestId('bubble-sick')).toBeVisible();
});

test('the same page from a link is a page as usual', async ({ page }) => {
  await seed(page);
  await page.goto('sick');
  await expect(page.getByTestId('sick-mode')).toBeVisible();
  await expect(page.getByTestId('drop')).toHaveCount(0);
  await button(page, 'Fermer').tap();
  await expect(page.getByTestId('bubble-sick')).toBeVisible();
});

test('pouches are always in the column: one opens itself, several open their list', async ({ page }) => {
  await seed(page, [pouch('a', 'Trousse du sac', 2)]);
  await page.goto('./');
  await expect(page.getByRole('link', { name: 'Trousse du sac · Complète' })).toBeVisible();
  await page.getByTestId('bubble-pouches').tap();
  await expect(page).toHaveURL(/\/pouch\/a$/);
  await expect(page.getByTestId('pouch-line')).toContainText('2/2');

  await page.evaluate((p) => localStorage.setItem('remeed-pouches', JSON.stringify({ state: { pouches: p }, version: 0 })), [pouch('a', 'Trousse du sac', 2), pouch('b', 'Voiture', 1)]);
  await page.goto('./');
  await expect(page.getByTestId('bubble-pouches')).toContainText('1 à remettre');
  await page.getByTestId('bubble-pouches').tap();
  await expect(page).toHaveURL(/\/pouches$/);
  await expect(page.getByTestId('pouch-card')).toHaveCount(2);
});

test('the page flows around the bubbles: nothing it says is under one, at any scroll', async ({ page }) => {
  await seed(page, [pouch('a', 'Trousse du sac', 1)]);
  await page.addInitScript(() => {
    const at = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    localStorage.setItem('remeed-bubbles', JSON.stringify({ sick: 1, pouches: 1 }));
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: [1, 2, 3, 4].map((h) => ({ id: `g${h}`, kind: 'glucose', at: at(h), value: 110 + h * 9 })) }, version: 0 }));
    localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: ['08:00', '09:00', '10:00'].map((time, i) => ({ id: `r${i}`, kind: 'custom', title: `Rappel ${i}`, time, everyDays: 1, enabled: true })), dismissed: [] }, version: 1 }));
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('./');
  await expect(page.getByTestId('bubble-pouches')).toBeVisible();
  /** The words, pictures and buttons of the page that a bubble covers. */
  const covered = () =>
    page.evaluate(() => {
      const bubbles = [...document.querySelectorAll('[data-testid="today-bubbles"] > *')].map((b) => b.getBoundingClientRect());
      const column = [...document.querySelectorAll<HTMLElement>('div')].find((d) => d.style.clipPath.startsWith('path') && d.scrollHeight > d.clientHeight)!;
      const out: string[] = [];
      const check = (r: DOMRect, name: string) => {
        if (r.width && bubbles.some((b) => r.left < b.right - 0.5 && r.right > 0 && r.top < b.bottom - 6 && r.bottom > b.top + 6)) out.push(name);
      };
      const walk = document.createTreeWalker(column, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(walk.currentNode);
        if (walk.currentNode.textContent!.trim()) check(range.getBoundingClientRect(), walk.currentNode.textContent!);
      }
      column.querySelectorAll('svg').forEach((s) => check(s.getBoundingClientRect(), 'svg'));
      return out;
    });
  const end = await page.evaluate(() => { const d = [...document.querySelectorAll<HTMLElement>('div')].find((x) => x.style.clipPath.startsWith('path'))!; return d.scrollHeight - d.clientHeight; });
  expect(end).toBeGreaterThan(200);
  for (let y = 0; y <= end; y += 45) {
    await scrollTo(page, y);
    await expect.poll(covered, { message: `scrolled to ${y}` }).toEqual([]);
  }
  // Out of reach again, all is back in its place.
  await scrollTo(page, 0);
  await expect.poll(covered).toEqual([]);
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('div')].some((d) => d.scrollWidth > d.clientWidth + 1 && getComputedStyle(d).overflowX === 'auto'))).toBe(false);
});
