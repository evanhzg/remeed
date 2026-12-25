// The Supabase functions get copies of lib/ files (scripts/build-functions.sh). A file
// that imports one the script does not copy into a function stops that function loading.

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const tmp = mkdtempSync(join(tmpdir(), 'remeed-functions-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));

describe('function bundles', () => {
  it('resolve every relative import once built', () => {
    // Built in a copy: the script writes next to its own sources.
    for (const d of ['lib', 'supabase/functions']) cpSync(join(root, d), join(tmp, d), { recursive: true, filter: (p) => !p.endsWith('_shared') });
    cpSync(join(root, 'scripts/build-functions.sh'), join(tmp, 'scripts/build-functions.sh'));
    execFileSync('sh', [join(tmp, 'scripts/build-functions.sh')]);
    const files = sources(join(tmp, 'supabase/functions'));
    expect(files.some((f) => f.includes('_shared'))).toBe(true);
    const missing = files.flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|^import\s+)['"](\.{1,2}\/[^'"]+)['"]/gm)]
        .filter((m) => !existsSync(resolve(dirname(f), m[1])))
        .map((m) => `${relative(tmp, f)} imports ${m[1]}`),
    );
    expect(missing).toEqual([]);
  });
});
