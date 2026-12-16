import { expect, type Page, test as base } from '@playwright/test';

/**
 * Every test runs signed out, can't reach Supabase, and fails on a console
 * error or an uncaught exception.
 */
export const test = base.extend<{ guard: void }>({
  guard: [
    async ({ context, page }, use) => {
      const problems: string[] = [];
      await context.route(/supabase\.(co|in)/, (route) => {
        problems.push(`request to Supabase: ${route.request().url()}`);
        return route.abort();
      });
      await context.routeWebSocket(/supabase\.(co|in)/, (ws) => {
        problems.push(`websocket to Supabase: ${ws.url()}`);
        ws.close();
      });
      page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
export const field = (page: Page, name: string | RegExp) => page.getByRole('textbox', { name, exact: typeof name === 'string' });
export const tab = (page: Page, name: string) => page.getByRole('tab', { name });
