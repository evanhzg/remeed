import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// A native build on a phone set to dark must not flash white at start.
describe('native splash', () => {
  it('has a dark variant with its own image', () => {
    const { plugins } = JSON.parse(readFileSync('app.json', 'utf8')).expo as { plugins: (string | [string, { dark?: { image: string; backgroundColor: string } }])[] };
    const splash = plugins.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen') as [string, { dark?: { image: string; backgroundColor: string } }];
    expect(splash[1].dark?.backgroundColor).toBe('#0b0e1c');
    expect(existsSync(splash[1].dark?.image ?? '')).toBe(true);
  });
});
