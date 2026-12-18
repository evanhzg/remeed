import { describe, expect, it } from 'vitest';
import { authOptions, providerOf, safeReturn } from './authCore';

describe('sign-in options', () => {
  it('shows what the server turns on', () => {
    expect(authOptions({ external: { google: true, facebook: false, email: true }, passkeys_enabled: true })).toEqual({ providers: ['google'], passkeys: true });
    expect(authOptions({ external: { github: true } }).providers).toEqual([]);
  });
  it('nothing extra from an empty or broken answer', () => {
    expect(authOptions(null)).toEqual({ providers: [], passkeys: false });
    expect(authOptions('<html>')).toEqual({ providers: [], passkeys: false });
  });
  it('comes back only to a path of the app', () => {
    expect(safeReturn('/welcome?at=account')).toBe('/welcome?at=account');
    expect(safeReturn('//evil.example')).toBe('/');
    expect(safeReturn('https://evil.example')).toBe('/');
    expect(safeReturn('/auth?code=1')).toBe('/');
    expect(safeReturn(undefined)).toBe('/');
  });
  it('names linked accounts', () => {
    expect(providerOf({ provider: 'google' })).toBe('google');
    expect(providerOf({ provider: 'email' })).toBe('email');
    expect(providerOf({ provider: 'github' })).toBe('other');
  });
});
