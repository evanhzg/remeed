import { describe, expect, it } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { slug, SLUG, index } = require('./preview-site.js') as typeof import('./preview-site.js');

describe('a branch site', () => {
  it('keeps a short, plain branch name as it is', () => {
    expect(slug('persona-pr7-first-run')).toBe('persona-pr7-first-run');
    expect(slug('dev-per-branch')).toBe('dev-per-branch');
  });

  it('makes any other name safe, and never gives two branches the same folder', () => {
    const names = ['fix/a', 'fix-a', 'Fix-A', 'fix_a', 'fix--a', '-fix-a-', 'été', '日本', 'x'.repeat(60), 'x'.repeat(61)];
    const slugs = names.map(slug);
    for (const s of slugs) {
      expect(s).toMatch(SLUG);
      expect(s.length).toBeLessThanOrEqual(47);
    }
    expect(new Set(slugs).size).toBe(names.length);
    expect(slug('fix/a')).toMatch(/^fix-a-[0-9a-f]{6}$/);
    expect(slug('日本')).toMatch(/^[0-9a-f]{6}$/);
  });

  it('is the same every time', () => {
    expect(slug('feature/Sign-In')).toBe(slug('feature/Sign-In'));
  });

  it('lists the open pull requests, newest first, their titles escaped', () => {
    const page = index([
      { number: 3, title: 'Older', headRefName: 'older', url: 'https://github.com/x/y/pull/3' },
      { number: 9, title: '<b>New</b> & "fun"', headRefName: 'feat/new', url: 'https://github.com/x/y/pull/9' },
    ]);
    expect(page).toContain(`<a href="/b/${slug('feat/new')}/">&#60;b&#62;New&#60;/b&#62; &#38; &#34;fun&#34;</a>`);
    expect(page).not.toContain('<b>New</b>');
    expect(page.indexOf('<small>#9 ')).toBeLessThan(page.indexOf('<small>#3 '));
    expect(index([])).toContain('No pull request is open.');
  });
});
