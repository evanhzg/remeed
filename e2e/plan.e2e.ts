import type { Page } from '@playwright/test';
import { button, expect, test } from './fixtures';

const seed = (page: Page) =>
  page.addInitScript(() => {
    if (localStorage.getItem('remeed-goals')) return;
    const put = (k: string, state: object, version = 1) => localStorage.setItem(k, JSON.stringify({ state, version }));
    const at = 1;
    const goal = (id: string, title: string, accent: string) => ({ id, title, accent, createdAt: at, updatedAt: at });
    const step = (id: string, goalId: string, done: boolean) => ({ id, goalId, title: `Étape ${id}`, kind: 'check', done, createdAt: at, updatedAt: at });
    put('remeed-goals', {
      goals: [goal('a', 'Pas commencé', 'plum'), goal('b', 'Bien parti', 'clay'), goal('c', 'Tout est fait', 'teal')],
      steps: [step('1', 'a', false), step('2', 'b', true), step('3', 'b', false), step('4', 'c', true)],
    });
    const item = (id: string, text: string) => ({ id, listId: 'l', text, done: false, createdAt: at, updatedAt: at });
    put('remeed-lists', { lists: [{ id: 'l', name: 'Marché', kind: 'groceries', createdAt: at, updatedAt: at }], entries: [item('p', 'Pommes'), item('q', 'Lait'), item('r', 'Savon')], history: {} }, 0);
  });

/** One finger from a place to another; the browser's own touches can't be made in every engine. */
const swipe = (page: Page, selector: string, dx: number, dy = 0) =>
  page.evaluate(
    async ([sel, x, y]) => {
      const el = document.querySelector(sel as string)!;
      const r = el.getBoundingClientRect();
      const [x0, y0] = [r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)];
      const send = (type: string, k: number) => {
        const at = [x0 + k * (x as number), y0 + k * (y as number)];
        const p = { identifier: 1, target: el, clientX: at[0], clientY: at[1], pageX: at[0], pageY: at[1] };
        el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches: type === 'touchend' ? [] : [p], changedTouches: [p] }));
      };
      send('touchstart', 0);
      for (const k of [0.15, 0.4, 0.7, 1]) {
        await new Promise((ok) => setTimeout(ok, 12));
        send('touchmove', k);
      }
      send('touchend', 1);
    },
    [selector, dx, dy] as const,
  );
const on = (page: Page, name: string) => expect(button(page, name)).toHaveAttribute('aria-pressed', 'true');
/** Nothing of the movement stays on the page. */
const atRest = (page: Page) => expect.poll(() => page.getByTestId('tab-page').evaluate((e) => e.style.transform + e.style.opacity + e.style.transition)).toBe('');

test('a swipe goes to the tab beside, a scroll or the ends do not', async ({ page }) => {
  await seed(page);
  await page.goto('plan?tab=lists');
  await on(page, 'Listes');
  await swipe(page, '[data-testid="list-card"]', -190);
  await on(page, 'Objectifs');
  await expect(page).toHaveURL(/tab=goals/);
  await atRest(page);
  // The last one: nothing more on that side.
  await swipe(page, '[data-testid="goal-card"]', -190);
  await atRest(page);
  await on(page, 'Objectifs');
  await swipe(page, '[data-testid="goal-card"]', 30, 160);
  await on(page, 'Objectifs');
  await swipe(page, '[data-testid="goal-card"]', 190);
  await on(page, 'Listes');
  await atRest(page);
  await swipe(page, '[data-testid="list-card"]', 190);
  await on(page, 'Calendrier');
  await atRest(page);
  // The month has a swipe of its own.
  const month = page.getByTestId('calendar-month');
  await expect(month).toBeVisible();
  await swipe(page, '[data-testid="calendar-month"]', 190);
  await expect(month).toBeVisible();
  await on(page, 'Calendrier');
});

test('goals are told apart by how far they are', async ({ page }) => {
  await seed(page);
  await page.goto('plan?tab=goals');
  await expect(page.getByTestId('goals-doing')).toContainText(/En cours · 1.*Bien parti.*50 %/);
  await expect(page.getByTestId('goals-todo')).toContainText(/À commencer · 1.*Pas commencé/);
  await expect(page.getByTestId('goals-done')).toContainText(/Atteints · 1.*Tout est fait/);
  await expect(page.getByTestId('goals-doing').getByTestId('fill')).toHaveCount(1);
  await expect(page.getByTestId('goals-todo').getByTestId('fill')).toHaveCount(0);
});

test('a list by aisle: each its card, rolled up or as a grid, and kept so', async ({ page }) => {
  await seed(page);
  await page.goto('lists/l');
  const blocks = page.getByTestId('to-buy').getByTestId('list-block');
  await expect(blocks).toHaveCount(3);
  const colors = await blocks.evaluateAll((all) => all.map((b) => getComputedStyle(b).backgroundColor));
  expect(new Set(colors).size).toBe(3);

  await button(page, 'Replier Frais').tap();
  await expect(page.getByRole('checkbox', { name: 'Lait' })).toHaveCount(0);
  await button(page, 'En grille').tap();
  const boxes = await Promise.all(['Pommes', 'Savon'].map((name) => page.getByRole('checkbox', { name }).boundingBox()));
  expect(boxes.every((b) => b!.width < 200 && b!.height >= 100)).toBe(true);

  await page.reload();
  await expect(button(page, 'En grille')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Déplier Frais').tap();
  await page.getByRole('checkbox', { name: 'Lait' }).tap();
  await expect(page.getByTestId('taken')).toContainText('Lait');
  await expect(blocks).toHaveCount(2);
  // Editing is on each card too.
  await button(page, 'Modifier Pommes').tap();
  await expect(page.getByTestId('entry-sheet')).toBeVisible();
});

test('a suggestion is turned on or put away from its card', async ({ page }) => {
  await page.goto('plan');
  const card = (name: string) => page.getByTestId('suggestion-card').filter({ hasText: name });
  await expect(card('Insuline lente')).toBeVisible();
  await card('Insuline lente').getByRole('button', { name: 'Masquer · Insuline lente' }).tap();
  await expect(card('Insuline lente')).toHaveCount(0);
  await card('Glycémie du matin').getByRole('button', { name: 'Activer · Glycémie du matin' }).tap();
  await expect(card('Glycémie du matin')).toHaveCount(0);
  await expect(page.getByTestId('reminder-row')).toContainText('Glycémie du matin');
});
