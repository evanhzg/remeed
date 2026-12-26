import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { check, fix } = createRequire(import.meta.url)('../scripts/typography.js') as { check: () => { file: string; line: number; raw: string }[]; fix: (raw: string) => string };

describe('French typography', () => {
  it('no string of the app has a plain space before : ; ? !, inside « », a straight apostrophe or "(e)"', () => {
    // `node scripts/typography.js` fixes what is listed here.
    expect(check().map((f) => `${f.file}:${f.line} ${f.raw.slice(0, 60)}`)).toEqual([]);
  }, 60_000); // Parses every source file: slow on a busy machine.
  it('corrects French and leaves English alone', () => {
    expect(fix("L'eau : « oui » ? Vous êtes seul(e) !")).toBe('L’eau\u00a0: «\u00a0oui\u00a0»\u00a0? Vous êtes seul·e\u00a0!');
    expect(fix("Don't stop: it's the person's own, isn't it?")).toBe("Don't stop: it's the person's own, isn't it?");
    expect(fix(' ?[x×] ')).toBe(' ?[x×] ');
  });
});
