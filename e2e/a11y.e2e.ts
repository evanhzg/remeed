import type { Page } from '@playwright/test';
import { button, CONFIRM_MS, expect, field, tab, test } from './fixtures';

// The testers' steps of R011, R032, R033, R041, R052, R089, R090, R095 and R101.

const item = (id: string, name: string, extra: object = {}) => ({ id, name, icon: 'cube', unit: 'cp', qty: 40, minQty: 1, leadDays: 7, createdAt: Date.now() - 1000, type: 'other', ...extra });
const LONG = 'Metformine Biogaran 1000 mg comprimés pelliculés';
const STOCK = [
  item('m', LONG, { type: 'medication' }),
  item('e', 'Doliprane 1 g · Mme Petit', { expiresAt: Date.now() - 86_400_000 }),
  item('s', 'Bandelettes', { qty: 2, minQty: 5 }),
];

async function seed(page: Page, { list = false, reminders = true } = {}) {
  await page.addInitScript(
    ({ items, list, reminders, long }) => {
      if (localStorage.getItem('seeded')) return;
      localStorage.setItem('seeded', '1');
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2, stockList: list, stockSort: 'urgency' }, version: 0 }));
      if (reminders) {
        const r = { id: 'r1', kind: 'custom', title: `Prendre ${long}`, time: '00:01', everyDays: 1, enabled: true, createdAt: Date.now() - 86_400_000, updatedAt: 1 };
        localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: [r], dismissed: [] }, version: 1 }));
      }
    },
    { items: STOCK, list, reminders, long: LONG },
  );
}

/** Words cut short, by an ellipsis or a line limit, and boxes that leave the window (not inside a sideways scroller). */
const cut = (page: Page) =>
  page.evaluate(() => {
    const bad: string[] = [];
    const scrollsSideways = (el: Element) => {
      for (let n = el.parentElement; n; n = n.parentElement) if (/auto|scroll/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth + 1) return true;
      return false;
    };
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="screen"] div, [data-testid="screen"] h1, [data-testid="screen"] h2, [role="tablist"] div')) {
      if (!el.offsetParent || el.closest('[aria-hidden="true"]')) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!own) continue;
      const st = getComputedStyle(el);
      const clipped = st.overflow !== 'visible' && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2);
      const box = el.getBoundingClientRect();
      const out = (box.right > window.innerWidth + 1 || box.left < -1) && !scrollsSideways(el);
      if (clipped || out) bad.push(`${clipped ? 'cut' : 'out'}: ${el.textContent!.trim().slice(0, 60)}`);
    }
    return bad;
  });

const SCREENS = ['./', 'stock', 'plan', 'follow', 'item/m', 'settings', 'add', 'log'];

for (const [what, width, height] of [['a page zoomed to 200 %', 195, 422], ['a folded phone', 344, 882]] as const) {
  test(`${what}: no name, title or button is cut (R041)`, async ({ page }) => {
    test.slow();
    await seed(page);
    await page.setViewportSize({ width, height });
    for (const path of SCREENS) {
      await page.goto(path);
      await expect(page.getByTestId('screen').last()).toBeVisible();
      await expect.poll(() => cut(page), { message: path }).toEqual([]);
    }
    await page.goto('stock');
    await expect(page.getByTestId('item-card').filter({ hasText: LONG })).toBeVisible();
  });
}

test('with the largest text chosen, nothing is cut and the tabs keep their words (R041, R090)', async ({ page }) => {
  test.slow();
  await seed(page);
  await page.addInitScript(() => localStorage.setItem('remeed-text-size', 'larger'));
  for (const path of ['./', 'stock', 'plan', 'follow', 'settings']) {
    await page.goto(path);
    await expect(page.getByTestId('screen').last()).toBeVisible();
    await expect.poll(() => cut(page), { message: path }).toEqual([]);
  }
  await expect(tab(page, "Aujourd’hui").getByText("Aujourd’hui")).toBeVisible();
});

test('at 360 px with the largest text the tabs keep their words (R041, R101)', async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => localStorage.setItem('remeed-text-size', 'larger'));
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('plan');
  await expect(tab(page, "Aujourd’hui").getByText("Aujourd’hui")).toBeVisible();
  await expect(button(page, 'Objectifs').getByText('Objectifs')).toBeVisible();
  await expect.poll(() => cut(page)).toEqual([]);
});

test('nothing on screen forbids a pinch (R011)', async ({ page }) => {
  await seed(page);
  // Readings as a sensor gives them, so that the report draws its curve; being ill, for a bubble to open over Today.
  await page.addInitScript(() => {
    const entries = Array.from({ length: 480 }, (_, i) => ({ id: `cl-${i}`, kind: 'glucose', at: new Date(Date.now() - i * 900_000).toISOString(), value: 100 + (i % 60) }));
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries }, version: 0 }));
    localStorage.setItem('remeed-care', JSON.stringify({ state: { care: { conditions: ['diabetes'], measures: [], custom: [] }, tracks: [] }, version: 0 }));
    localStorage.setItem('remeed-modes', JSON.stringify({ state: { modes: { sick: { since: new Date().toISOString().slice(0, 10), every: 3 }, trips: [], plan: '' } }, version: 0 }));
  });
  const forbidding = () => page.evaluate(() => [...document.querySelectorAll('*')].filter((el) => getComputedStyle(el).touchAction === 'pan-y').length);
  for (const [path, drawn] of [['./', 'screen'], ['plan?tab=agenda', 'screen'], ['glucose-report', 'agp-chart']] as const) {
    await page.goto(path);
    await expect(page.getByTestId(drawn).last()).toBeVisible();
    await expect.poll(forbidding, { message: path }).toBe(0);
  }
  await page.goto('./');
  await page.getByTestId('bubble-sick').tap();
  await expect(page.getByTestId('sick-mode')).toBeVisible();
  await expect.poll(forbidding, { message: 'the sheet over Today' }).toBe(0);
});

test('the design and meeds pages are named, and the legal sections sit under one heading (R089)', async ({ page }) => {
  for (const [path, title] of [['design', 'remeed design · remeed'], ['meeds', /meeds · remeed$/]] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(title);
  }
  await page.goto('legal');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
});

test('long names of foods, goals and lists are whole at 200% (R041)', async ({ page }) => {
  test.slow();
  await seed(page);
  await page.addInitScript(() => {
    const long = 'Préparation très longue et détaillée';
    localStorage.setItem('remeed-meals', JSON.stringify({ state: { foods: [{ id: 'f1', name: long, carbs: 25 }], meals: [] }, version: 0 }));
    localStorage.setItem('remeed-goals', JSON.stringify({
      state: { goals: [{ id: 'g1', title: long, accent: 'sage', createdAt: 1, updatedAt: 1 }], steps: [{ id: 's1', goalId: 'g1', title: long, kind: 'check', due: new Date().toISOString().slice(0, 10), createdAt: 1, updatedAt: 1 }] },
      version: 1,
    }));
    localStorage.setItem('remeed-lists', JSON.stringify({ state: { lists: [{ id: 'l1', name: long, kind: 'todo', createdAt: 1, updatedAt: 1 }], entries: [] }, version: 0 }));
  });
  await page.setViewportSize({ width: 195, height: 700 });
  for (const path of ['./', 'meals', 'plan?tab=lists']) {
    await page.goto(path);
    await expect(page.getByText('Préparation très longue').first(), path).toBeAttached();
    await expect.poll(() => cut(page), { message: path }).toEqual([]);
  }
});

test('the list view at 360 px keeps the person’s name whole (R041)', async ({ page }) => {
  await seed(page, { list: true });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('stock');
  await expect(page.getByTestId('stock-row').filter({ hasText: 'Mme Petit' })).toBeVisible();
  await expect.poll(() => cut(page)).toEqual([]);
});

test('the page can be pinched, and its text follows the browser’s size and the one chosen (R011, R090)', async ({ page }) => {
  await seed(page);
  await page.goto('stock');
  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(viewport).not.toContain('maximum-scale');
  expect(viewport).not.toContain('user-scalable');
  // A two-finger move is left to the browser.
  expect(await page.evaluate(() => document.body.dispatchEvent(new Event('gesturestart', { bubbles: true, cancelable: true })))).toBe(true);

  const name = page.getByTestId('item-card').getByText('Bandelettes', { exact: true });
  const px = () => name.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const usual = await px();
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  expect(await px()).toBeCloseTo(usual * 2, 0);

  await page.goto('settings/look');
  await page.getByTestId('text-size').getByRole('button', { name: 'Très grande' }).or(page.getByTestId('text-size').getByRole('radio', { name: 'Très grande' })).tap();
  await page.goto('stock');
  await expect.poll(px).toBeCloseTo(usual * 1.3, 0);
});

test('the page says which language it speaks (R033)', async ({ page }) => {
  await page.goto('stock');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await page.evaluate(() => localStorage.setItem('remeed-lang', 'en'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test.describe('an English phone', () => {
  test.use({ locale: 'en-US' });
  test('is read in English (R033)', async ({ page }) => {
    await page.goto('stock');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});

test('−1, +1, Done and the other list say which thing they act on, and what changed is said (R032)', async ({ page }) => {
  await seed(page);
  await page.goto('stock');
  await button(page, `−1 ${LONG} (reste 40 cp)`).tap();
  await expect(page.locator('#said')).toHaveText(`${LONG} : reste 39 cp`);
  await expect(button(page, `+1 ${LONG} (reste 39 cp)`)).toBeVisible();
  await expect(button(page, 'Autre liste · Bandelettes')).toBeVisible();

  await page.goto('plan');
  await expect(button(page, `Fait · Prendre ${LONG}`)).toBeVisible();

  await page.goto('item/s');
  await button(page, 'Supprimer').tap();
  await expect(page.locator('#said')).toHaveText('Toucher encore pour supprimer');
});

test('levels have shapes, not only colours, and what is urgent shows a whole ring (R052)', async ({ page }) => {
  await seed(page, { list: true });
  await page.goto('stock');
  const glyph = (level: string) => page.getByTestId(`level-${level}`).first().innerText();
  const [now, soon, ok] = [await glyph('now'), await glyph('soon'), await glyph('ok')];
  expect(new Set([now, soon, ok]).size).toBe(3);
  await button(page, 'Cartes').tap();
  await expect(page.getByTestId('ring-now')).toHaveCount(1);
});

test('day by day bars have a legend, stripes for "below" and each day’s numbers (R052)', async ({ page }) => {
  await page.addInitScript(() => {
    const at = (days: number, value: number, n: number) => ({ id: `g${n}`, kind: 'glucose', value, at: new Date(Date.now() - days * 86_400_000).toISOString(), updatedAt: 1 });
    localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: [at(1, 55, 1), at(1, 120, 2), at(2, 260, 3), at(2, 110, 4)] }, version: 0 }));
  });
  await page.goto('follow?tab=trends');
  const bars = page.getByTestId('day-bars');
  for (const word of ['Au-dessus', 'Dans la cible', 'Sous']) await expect(page.getByTestId('day-legend')).toContainText(word);
  expect(await bars.getByTestId('bar-below').first().evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('repeating-linear-gradient');
  await bars.getByRole('button', { name: /1 sous la cible, 1 dedans, 0 au-dessus/ }).tap();
  await expect(page.getByTestId('day-numbers')).toContainText('1 sous la cible, 1 dedans');
});

test('each screen has its title, one main landmark, its heading first, and takes the focus (R089)', async ({ page }) => {
  await seed(page);
  await page.goto('stock');
  await expect(page).toHaveTitle('Stock · remeed');
  await expect(page.getByRole('main')).toHaveCount(1);
  const first = () => page.getByTestId('screen').filter({ visible: true }).last().locator('h1, h2, h3').first().evaluate((el) => `${el.tagName} ${el.textContent}`);
  expect(await first()).toBe('H1 Stock');

  await button(page, 'Réglages').tap();
  await expect(page).toHaveTitle('Réglages · remeed');
  await expect(page.getByRole('heading', { level: 1, name: 'Réglages' })).toBeFocused();
  // Settings keep a tab lit, and are none of the tabs.
  await expect(page.getByRole('tab', { selected: true })).toHaveCount(0);
  await expect(page.getByRole('main')).toHaveCount(1);

  await button(page, 'Retour').tap();
  await expect(tab(page, 'Stock')).toHaveAttribute('aria-selected', 'true');
});

test('Escape closes the add and log screens, Alt+Shift+N and Alt+Shift+S open and search, Enter saves (R095)', async ({ page }) => {
  const many = Array.from({ length: 12 }, (_, n) => item(`j${n}`, `Bocal ${n}`));
  await page.addInitScript((items) => {
    if (!localStorage.getItem('remeed-v1')) localStorage.setItem('remeed-v1', JSON.stringify({ state: { items, moves: [] }, version: 2 }));
  }, many);
  await page.goto('stock');
  await expect(page.getByTestId('item-card').first()).toBeVisible();
  await page.keyboard.press('Alt+Shift+S');
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.getByRole('searchbox').blur();

  await page.keyboard.press('Alt+Shift+N');
  await expect(page).toHaveURL(/\/add$/);
  // The screen is there, and listening, once its heading has the focus.
  await expect(page.getByRole('heading', { level: 1, name: 'Ajouter' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/stock$/);

  await page.keyboard.press('Alt+Shift+N');
  await page.getByRole('button', { name: /Autre Tout/ }).tap();
  await field(page, 'Nom').fill('Pansements');
  await field(page, 'Quantité').fill('3');
  // With something typed, Escape asks first, and the same press does not answer.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('discard-dialog')).toBeVisible();
  await button(page, 'Continuer').tap();
  await field(page, 'Quantité').press('Enter');
  await expect(page).not.toHaveURL(/\/add$/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('remeed-v1'))).toContain('Pansements');

  await page.goto('follow');
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.keyboard.press('Alt+Shift+N');
  await expect(page).toHaveURL(/\/log$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Saisie' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/follow$/);
});

test('a sheet asks before it drops what was typed (R095)', async ({ page }) => {
  await page.goto('costs');
  await button(page, /Ajouter/).first().tap();
  const sheet = page.getByTestId('cost-form');
  const what = sheet.getByRole('textbox', { name: 'Quoi' });
  const asked = page.getByTestId('discard-dialog');
  await what.fill('Consultation');
  // Escape, the × and a tap outside alike.
  for (const [i, close] of [() => what.press('Escape'), () => sheet.getByRole('button', { name: 'Fermer' }).tap(), () => page.mouse.click(5, 5)].entries()) {
    // Escape counts once the sheet has slid in: tried until it does.
    await expect(async () => {
      await close();
      await expect(asked).toBeVisible({ timeout: 1000 });
    }, `way ${i}`).toPass();
    await button(page, 'Continuer').tap();
    await expect(what).toHaveValue('Consultation');
  }
  await what.fill('');
  await what.press('Escape');
  await expect(sheet).toBeHidden();
});

test('a stepper names what it counts when that is not a stock (R032)', async ({ page }) => {
  await page.goto('prescription');
  await expect(button(page, 'Déjà faites : 0, une de plus')).toBeVisible();
  await button(page, /^Délivrances prévues en tout\s: \d+, une de plus$/).tap();
  await expect(page.locator('#said')).toHaveText(/^Délivrances prévues en tout\s: \d+$/);
  await expect(page.getByRole('button', { name: /reste/ })).toHaveCount(0);
  await page.goto('meals');
  await button(page, 'Nouvel aliment').tap();
  await field(page, 'Nom').first().fill('Pomme');
  await field(page, 'Glucides par portion (g)').fill('15');
  await field(page, 'Nom').first().press('Enter');
  await button(page, 'Composer un repas').tap();
  await button(page, /^Pomme\s: une demi-portion de plus/).tap();
  await expect(page.locator('#said')).toHaveText('Pomme : portions 0,5');
});

test('the new quantity is said when the card changes group (R032)', async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    const raw = JSON.parse(localStorage.getItem('remeed-v1')!);
    raw.state.items = [{ id: 'a', name: 'Aspirine', icon: 'cube', unit: 'cp', qty: 6, minQty: 5, leadDays: 7, createdAt: Date.now(), type: 'other' }];
    localStorage.setItem('remeed-v1', JSON.stringify(raw));
  });
  await page.goto('stock');
  await button(page, /^−1 Aspirine/).tap();
  await expect(page.locator('#said')).toHaveText(/Aspirine\s: reste 5 cp/);
});

test('Escape never drops what was typed (R095)', async ({ page }) => {
  await seed(page);
  // The quantity being typed: Escape gives up the typing, and stays.
  await page.goto('stock');
  await page.goto('item/m');
  await button(page, '40 cp, saisir le nombre').tap();
  const count = page.getByRole('textbox', { name: 'Saisir le nombre (cp)' });
  await count.fill('12');
  await count.press('Escape');
  await expect(count).toHaveCount(0);
  await expect(page).toHaveURL(/\/item\/m$/);
  await expect(button(page, /reste 40 cp/).first()).toBeVisible();

  // A screen that does not ask before leaving: nothing happens while it holds words.
  await page.goto('join');
  const link = page.locator('input').first();
  await link.fill('https://remeed.fr/join#abc');
  await link.press('Escape');
  await link.blur();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\/join$/);
  await link.fill('');
  await link.press('Escape');
  await expect(page).not.toHaveURL(/\/join$/);
});

test('Enter in a search does not save the form around it', async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    const raw = JSON.parse(localStorage.getItem('remeed-v1')!);
    raw.state.items = Array.from({ length: 12 }, (_, i) => ({ id: `b${i}`, name: `Bocal ${i}`, icon: 'cube', unit: 'u', qty: 3, minQty: 1, leadDays: 7, createdAt: Date.now(), type: 'other' }));
    localStorage.setItem('remeed-v1', JSON.stringify(raw));
  });
  await page.goto('reminder');
  await field(page, 'Titre').fill('Arroser');
  await button(page, 'Lier un article').tap();
  const search = page.getByRole('searchbox');
  await search.fill('Bocal 1');
  await search.press('Enter');
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\/reminder$/);
  // The only match is chosen.
  await search.fill('Bocal 11');
  await search.press('Enter');
  await expect(page.getByTestId('stock-picker').getByRole('button', { name: 'Bocal 11' })).toBeVisible();
  await expect(search).toHaveCount(0);
});

test('a second press is still needed to delete (R032)', async ({ page }) => {
  await seed(page);
  await page.goto('item/s');
  await button(page, 'Supprimer').tap();
  await page.waitForTimeout(CONFIRM_MS);
  await button(page, 'Toucher encore pour supprimer').tap();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('remeed-v1'))).not.toContain('Bandelettes');
});

test('the header and view buttons are written as well as drawn (R101)', async ({ page }) => {
  await seed(page);
  await page.goto('stock');
  const header = page.getByTestId('screen-header').last();
  for (const word of ['Scanner', 'Cercle', 'Réglages']) await expect(header.getByRole('button', { name: word }).getByText(word)).toBeVisible();
  for (const word of ['Cartes', 'Liste']) await expect(button(page, word).getByText(word)).toBeVisible();
  await expect(page.getByText('Autre liste').first()).toBeVisible();
});

test('the ways to view a goal are whole at 360 px (R041)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('remeed-goals', JSON.stringify({
      state: { goals: [{ id: 'g1', title: 'Mieux dormir', accent: 'sage', groupBy: 'chapter', createdAt: 1, updatedAt: 1 }], steps: [{ id: 's1', goalId: 'g1', title: 'Lire', kind: 'check', chapter: 'Semaine 1', createdAt: 1, updatedAt: 1 }] },
      version: 1,
    }));
  });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('goals/g1');
  await expect(page.getByText('Lire', { exact: true })).toBeVisible();
  await expect.poll(() => cut(page)).toEqual([]);
});

test('reordering keeps the reading order of the screen (R089)', async ({ page }) => {
  await page.addInitScript(() => {
    const step = (n: number, title: string) => ({ id: `s${n}`, goalId: 'g1', title, kind: 'check', createdAt: n, updatedAt: 1 });
    localStorage.setItem('remeed-goals', JSON.stringify({
      state: { goals: [{ id: 'g1', title: 'Mieux dormir', accent: 'sage', groupBy: 'chapter', createdAt: 1, updatedAt: 1 }], steps: [step(1, 'Zumba'), step(2, 'Marcher'), step(3, 'Lire')] },
      version: 1,
    }));
  });
  await page.goto('goals/g1');
  await button(page, 'Réorganiser').tap();
  const order = () => page.getByTestId('reorder-row').evaluateAll((rows) => {
    const texts = (list: Element[]) => list.map((r) => r.textContent);
    return { read: texts(rows), seen: texts([...rows].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)) };
  });
  await expect.poll(async () => (await order()).read).toEqual((await order()).seen);
  await button(page, 'Descendre Zumba').tap();
  await page.waitForTimeout(300);
  const after = await order();
  expect(after.read).toEqual(after.seen);
});
