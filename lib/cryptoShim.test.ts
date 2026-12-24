import { createHash, randomFillSync, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { addCrypto } from './cryptoShim';

const phone = {
  getRandomValues: <T extends Uint8Array>(a: T) => randomFillSync(a),
  randomUUID: () => randomUUID() as string,
  digest: async (algorithm: never, data: BufferSource) => {
    expect(algorithm).toBe('SHA-256');
    return new Uint8Array(createHash('sha256').update(data as Uint8Array).digest()).buffer;
  },
};
const hex = (b: ArrayBuffer) => Buffer.from(b).toString('hex');

describe('crypto on a phone', () => {
  it('gives the SHA-256 that Supabase asks for, by name or by object', async () => {
    const g = {} as { crypto: Crypto };
    addCrypto(g, phone);
    // The known answer for "abc" (FIPS 180-2).
    const abc = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    expect(hex(await g.crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc')))).toBe(abc);
    expect(hex(await g.crypto.subtle.digest({ name: 'sha-256' }, new TextEncoder().encode('abc')))).toBe(abc);
    await expect(g.crypto.subtle.digest('SHA-1', new Uint8Array())).rejects.toThrow('SHA-1');
  });

  it('gives ids and random bytes', () => {
    const g = {} as { crypto: Crypto };
    addCrypto(g, phone);
    expect(g.crypto.randomUUID()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect([...g.crypto.getRandomValues(new Uint8Array(32))].some((b) => b !== 0)).toBe(true);
  });

  it('leaves what is there already', () => {
    const mine = () => 'mine';
    const g = { crypto: { randomUUID: mine } } as unknown as { crypto: Crypto };
    addCrypto(g, phone);
    expect(g.crypto.randomUUID()).toBe('mine');
    expect(typeof g.crypto.subtle.digest).toBe('function');
  });
});
