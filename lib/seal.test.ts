import { describe, expect, it } from 'vitest';
import { isSealed, seal, sealKey, unseal } from './seal';

const secret = (n: number) => btoa(String.fromCharCode(...new Uint8Array(32).fill(n)));

describe('seal', () => {
  it('opens what it sealed, and never writes the same thing twice', async () => {
    const key = await sealKey(secret(1));
    const a = await seal(key, 'carelink:u1', 'eyJ.token.é');
    expect(isSealed(a)).toBe(true);
    expect(a).not.toContain('token');
    expect(await seal(key, 'carelink:u1', 'eyJ.token.é')).not.toBe(a);
    expect(await unseal(key, 'carelink:u1', a)).toBe('eyJ.token.é');
  });
  it('does not open for another account, with another key, or once altered', async () => {
    const key = await sealKey(secret(1));
    const a = await seal(key, 'carelink:u1', 'token');
    await expect(unseal(key, 'carelink:u2', a)).rejects.toThrow();
    await expect(unseal(await sealKey(secret(2)), 'carelink:u1', a)).rejects.toThrow();
    await expect(unseal(key, 'carelink:u1', `${a.slice(0, -6)}AAAA${a.slice(-2)}`)).rejects.toThrow();
  });
  it('refuses a missing or short key, and knows a value from before encryption', async () => {
    await expect(sealKey(undefined)).rejects.toThrow('seal key missing');
    await expect(sealKey(btoa('short'))).rejects.toThrow('seal key missing');
    expect(isSealed('eyJhbGciOi.x.y')).toBe(false);
    // Auth0's refresh tokens look like this.
    expect(isSealed('v1.MjAyNi0xMi0xNw')).toBe(false);
  });
});
