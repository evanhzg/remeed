import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { askIn, colonIn } from './punctuation';

describe('punctuation by language', () => {
  it('asks without a space in English and with a non-breaking one in French', () => {
    expect(askIn('Delete', false)).toBe('Delete?');
    expect(askIn('Supprimer', true)).toBe('Supprimer\u00a0?');
  });

  it('puts the colon right after the label in English, after a non-breaking space in French', () => {
    expect(`Stock${colonIn(false)} 3`).toBe('Stock: 3');
    expect(`Stock${colonIn(true)} 3`).toBe('Stock\u00a0: 3');
  });

  // Screens and components hold no French text of their own: a space before ? or : there is shared by both languages.
  it('leaves no French space before ? or : in templates shared by both languages', () => {
    const root = join(__dirname, '..');
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return files(path);
        return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !/(^text|Text)\.ts$/.test(name) ? [path] : [];
      });
    const shared = [...files(join(root, 'app')), ...files(join(root, 'components')), join(root, 'lib/careFormat.ts')];
    const found = shared.flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, at: `${path.slice(root.length + 1)}:${i + 1}` }))
        // A line that chooses by language (isFr ? 'Posé maintenant : …' : 'Placed now: …') is French on purpose.
        .filter(({ line }) => /[\u00a0\u202f][?:]/.test(line) && !line.includes('isFr'))
        .map(({ at }) => at),
    );
    expect(found).toEqual([]);
  });
});
