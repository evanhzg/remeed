import { describe, expect, it } from 'vitest';
import { authOptions, providerOf, safeReturn, nativeReturn, returnParams } from './authCore';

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

describe('back from the browser, on a phone', () => {
  it('returns to the app by its own scheme, and by its own Expo project in Expo Go', () => {
    expect(nativeReturn({ scheme: 'remeed-preview', expoGo: false, projectId: 'p-1' })).toBe('remeed-preview://auth');
    expect(nativeReturn({ scheme: 'remeed', expoGo: true, projectId: 'p-1' })).toBe('exp://u.expo.dev/p-1/--/auth');
  });

  it('reads what the provider said from the address', () => {
    expect(returnParams('remeed://auth?code=abc-123')).toEqual({ code: 'abc-123' });
    expect(returnParams('exp://u.expo.dev/p-1/--/auth?code=a%2Bb#')).toEqual({ code: 'a+b' });
    // A refusal comes in the query, in the fragment, or both.
    expect(returnParams('remeed://auth?error=access_denied&error_description=The+user+said+no')).toEqual({ error: 'access_denied', error_description: 'The user said no' });
    expect(returnParams('remeed://auth#error=server_error&error_description=email_signup_closed')).toEqual({ error: 'server_error', error_description: 'email_signup_closed' });
    expect(returnParams('remeed://auth')).toEqual({});
  });
});
