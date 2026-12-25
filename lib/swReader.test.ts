import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** public/sw.js taking over from an older version, with pretend caches. */
async function update(old: string, reader: string) {
  const URL_ = '/zxing_reader.wasm';
  const stores = new Map([['remeed-old', new Map([[URL_, new Response(old)]])]]);
  const open = async (name: string) => {
    const store = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
    return { match: async (key: string) => store.get(key)?.clone(), put: async (key: string, res: Response) => void store.set(key, res) };
  };
  const caches = { open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) };
  const on: Record<string, (e: { waitUntil: (p: Promise<unknown>) => void }) => void> = {};
  const self = { addEventListener: (type: string, fn: (typeof on)[string]) => (on[type] = fn), clients: { claim: async () => undefined } };
  const sum = createHash('sha256').update(reader).digest('hex');
  const source = readFileSync('public/sw.js', 'utf8').replace("const READER = '';", `const READER = '${sum}';`);
  new Function('self', 'caches', 'crypto', source)(self, caches, webcrypto);
  let done: Promise<unknown> = Promise.resolve();
  on.activate({ waitUntil: (p) => (done = p) });
  await done;
  return { names: [...stores.keys()], kept: await stores.get('remeed-dev')?.get(URL_)?.text() };
}

describe('the barcode reader across an update', () => {
  it('is carried over when it is the same file', async () => {
    expect(await update('reader', 'reader')).toEqual({ names: ['remeed-dev'], kept: 'reader' });
  });
  it('is dropped when this version has another', async () => {
    expect((await update('reader', 'newer reader')).kept).toBeUndefined();
  });
});
