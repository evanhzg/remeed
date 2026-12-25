import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Phones stay upright: dropping the line from one of these files would undo it unnoticed.
const read = (file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

describe('portrait lock', () => {
  it.each(['public/manifest.webmanifest', 'public/manifest-flat.webmanifest', 'public/manifest-en.webmanifest', 'public/manifest-flat-en.webmanifest'])('%s', (file) => {
    expect(read(file).orientation).toBe('portrait');
  });
  it('app.json', () => {
    expect(read('app.json').expo.orientation).toBe('portrait');
  });
});
