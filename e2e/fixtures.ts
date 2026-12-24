import { expect, type Page, test as base } from '@playwright/test';

/**
 * Every test can't reach Supabase, and fails on a console error or an uncaught
 * exception. It has no account, but sees the whole app as if signed in, unless it
 * says `guest` (without an account, only Plan and Stock: guest.e2e.ts).
 */
export const test = base.extend<{ guard: void; skipSetup: boolean; guest: boolean }>({
  // The first-launch set-up would stand in front of every test: mark it as seen, unless a test is about it.
  skipSetup: [true, { option: true }],
  guest: [false, { option: true }],
  guard: [
    async ({ context, page, skipSetup, guest, browserName }, use) => {
      const problems: string[] = [];
      // WebKit reports a file still loading when the test leaves the page. Chromium would tell a really missing one.
      const leaving = (text: string) => browserName === 'webkit' && /^AsyncRequireError: Loading module|^NetworkError:\s+A network error occurred/.test(text);
      if (!guest) await context.addInitScript(() => localStorage.setItem('remeed-test-signed-in', '1'));
      if (skipSetup) {
        await context.addInitScript(() => {
          if (!localStorage.getItem('remeed-nav-prefs')) {
            localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: 2, stockList: false, stockSort: 'urgency' }, version: 0 }));
          }
          // Someone with diabetes, unless the test says otherwise (care.e2e.ts).
          if (!localStorage.getItem('remeed-care')) {
            localStorage.setItem('remeed-care', JSON.stringify({ state: { care: { conditions: ['diabetes'], measures: [], custom: [] }, tracks: [] }, version: 0 }));
          }
        });
      }
      await context.route(/supabase\.(co|in)/, (route) => {
        // Which ways to sign in the server offers (lib/auth.ts): public, nothing of anyone's. None here.
        if (new URL(route.request().url()).pathname === '/auth/v1/settings') return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
        // Whether children's accounts are open (lib/tutorApi.ts), asked by the sign-in form: public too. Closed here.
        if (new URL(route.request().url()).pathname === '/rest/v1/rpc/tutors_open') return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: 'false' });
        problems.push(`request to Supabase: ${route.request().url()}`);
        return route.abort();
      });
      await context.routeWebSocket(/supabase\.(co|in)/, (ws) => {
        problems.push(`websocket to Supabase: ${ws.url()}`);
        ws.close();
      });
      page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && !leaving(m.text()) && problems.push(`console: ${m.text()}`));
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Between the two taps of a "tap again": sooner, the second is taken for the same tap (lib/useConfirm.ts). */
export const CONFIRM_MS = 700;

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
export const field = (page: Page, name: string | RegExp) => page.getByRole('textbox', { name, exact: typeof name === 'string' });
export const tab = (page: Page, name: string) => page.getByRole('tab', { name });
