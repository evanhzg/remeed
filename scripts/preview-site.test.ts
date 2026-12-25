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

  it('marks a plain name that looks marked, so it never takes the folder of the branch it imitates', () => {
    const marked = slug('fix/a');
    expect(slug(marked)).not.toBe(marked);
    expect(slug(marked)).toMatch(SLUG);
    expect(slug(marked.slice(-6))).not.toBe(marked.slice(-6));
    // A plain name with a short or non-hex ending stays as it is.
    expect(slug('pr-12345')).toBe('pr-12345');
    expect(slug('fix-abcdefg')).toBe('fix-abcdefg');
  });

  it('is the same every time', () => {
    expect(slug('feature/Sign-In')).toBe(slug('feature/Sign-In'));
  });

  it('lists the open pull requests, newest first, their titles escaped', () => {
    const page = index(
      [
        { number: 3, title: 'Older', headRefName: 'older', url: 'https://github.com/x/y/pull/3' },
        { number: 9, title: '<b>New</b> & "fun"', headRefName: 'feat/new', url: 'https://github.com/x/y/pull/9' },
      ],
      ['older', slug('feat/new')],
    );
    expect(page).toContain(`<a href="/b/${slug('feat/new')}/">&#60;b&#62;New&#60;/b&#62; &#38; &#34;fun&#34;</a>`);
    expect(page).not.toContain('<b>New</b>');
    expect(page.indexOf('<small>#9 ')).toBeLessThan(page.indexOf('<small>#3 '));
    expect(index([])).toContain('No pull request is open.');
  });

  it('links only the sites that are there; the others say when theirs comes', () => {
    const page = index(
      [
        { number: 4, title: 'Has one', headRefName: 'has-one', url: 'u4' },
        { number: 5, title: 'Not yet', headRefName: 'not-yet', url: 'u5' },
      ],
      ['has-one', 'closed-long-ago'],
    );
    expect(page).toContain('<a href="/b/has-one/">Has one</a>');
    expect(page).not.toContain('/b/not-yet/');
    expect(page).toContain("<span>Not yet</span> <em>no site yet");
    expect(page).not.toContain('closed-long-ago');
  });
});
