import { describe, expect, it } from 'vitest';
import { authOptions, providerOf, safeReturn } from './authCore';

describe('sign-in options', () => {
  it('shows what the server turns on', () => {
    expect(authOptions({ external: { google: true, facebook: false, email: true }, passkeys_enabled: true })).toEqual({ providers: ['google'], passkeys: true });
    expect(authOptions({ external: { 'custom:simplelogin': true } }).providers).toEqual(['custom:simplelogin']);
    expect(authOptions({ external: {}, custom_providers: [{ identifier: 'custom:simplelogin' }] }).providers).toEqual(['custom:simplelogin']);
    expect(authOptions({ external: { google: true } }, ['custom:simplelogin']).providers).toEqual(['google', 'custom:simplelogin']);
    expect(authOptions({ external: {} }, ['custom:nope']).providers).toEqual([]);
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
    expect(providerOf({ provider: 'custom:simplelogin' })).toBe('custom:simplelogin');
    expect(providerOf({ provider: 'github' })).toBe('other');
  });
});
