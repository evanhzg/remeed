/**
 * Ways to sign in besides e-mail and password: providers that vouch for the address
 * (Google, Facebook) and passkeys (Face ID, Touch ID, a device PIN,
 * a security key). Which are on is read from the server (GET /auth/v1/settings), so a
 * provider shows once it is set up there, on remeed.fr and on dev alike.
 */
export const PROVIDERS = ['google', 'facebook'] as const;
export type ProviderId = (typeof PROVIDERS)[number];

export type AuthOptions = { providers: ProviderId[]; passkeys: boolean };

export const NO_OPTIONS: AuthOptions = { providers: [], passkeys: false };

/** What the server's settings turn on. */
export function authOptions(settings: unknown): AuthOptions {
  const s = (settings ?? {}) as { external?: Record<string, unknown>; passkeys_enabled?: unknown };
  const ext = s.external ?? {};
  return { providers: PROVIDERS.filter((id) => ext[id] === true), passkeys: s.passkeys_enabled === true };
}

/** Where to come back after a provider's page: only a path of this app, never another site. */
export function safeReturn(path: unknown): string {
  return typeof path === 'string' && /^\/(?!\/)[^\s\\]*$/.test(path) && !path.startsWith('/auth') ? path : '/';
}

/** The provider's account, for the list of linked ones. */
export function providerOf(identity: { provider?: string }): ProviderId | 'email' | 'other' {
  const p = identity.provider ?? '';
  if (p === 'email') return 'email';
  return (PROVIDERS as readonly string[]).includes(p) ? (p as ProviderId) : 'other';
}
