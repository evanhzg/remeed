import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BRAND, BRAND_MARKS } from './brand';

describe('the mark', () => {
  it('is the same in the loader and the flat icon as in the app', () => {
    const html = readFileSync('public/index.html', 'utf8');
    const flat = readFileSync('public/icon-flat.svg', 'utf8');
    for (const d of [BRAND.pill, BRAND.piece, BRAND_MARKS]) expect(html).toContain(d);
    expect(flat).toContain(BRAND.pill + BRAND.piece);
    expect(flat).toContain(BRAND_MARKS);
  });
  it('only uses what the 3D tablet can draw', () => {
    for (const d of Object.values(BRAND)) expect(d).toMatch(/^[MLCZ0-9. -]+$/);
  });
});
