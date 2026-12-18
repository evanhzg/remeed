/**
 * Ways to sign in besides e-mail and password: providers that vouch for the address
 * (Google, Facebook, SimpleLogin by Proton) and passkeys (Face ID, Touch ID, a device PIN,
 * a security key). Which are on is read from the server (GET /auth/v1/settings), so a
 * provider shows once it is set up there, on remeed.fr and on dev alike.
 */
export const PROVIDERS = ['google', 'facebook', 'custom:simplelogin'] as const;
export type ProviderId = (typeof PROVIDERS)[number];

export type AuthOptions = { providers: ProviderId[]; passkeys: boolean };

export const NO_OPTIONS: AuthOptions = { providers: [], passkeys: false };

/**
 * What the server's settings turn on. They don't list custom providers (SimpleLogin): those the
 * build names (`extra`, EXPO_PUBLIC_EXTRA_SIGN_IN, "custom:simplelogin"), once set up on its server.
 */
export function authOptions(settings: unknown, extra: readonly string[] = []): AuthOptions {
  const s = (settings ?? {}) as { external?: Record<string, unknown>; custom_providers?: unknown; passkeys_enabled?: unknown };
  const ext = s.external ?? {};
  const custom = Array.isArray(s.custom_providers) ? s.custom_providers.map((c) => (typeof c === 'string' ? c : (c as { identifier?: string })?.identifier)) : [];
  const on = (id: ProviderId) => {
    const bare = id.replace(/^custom:/, '');
    return ext[id] === true || (id !== bare && (ext[bare] === true || custom.includes(id) || custom.includes(bare) || extra.includes(id)));
  };
  return { providers: PROVIDERS.filter(on), passkeys: s.passkeys_enabled === true };
}

/** Where to come back after a provider's page: only a path of this app, never another site. */
export function safeReturn(path: unknown): string {
  return typeof path === 'string' && /^\/(?!\/)[^\s\\]*$/.test(path) && !path.startsWith('/auth') ? path : '/';
}

/** The provider's account, for the list of linked ones. */
export function providerOf(identity: { provider?: string }): ProviderId | 'email' | 'other' {
  const p = identity.provider ?? '';
  if (p === 'email') return 'email';
  return (PROVIDERS as readonly string[]).includes(p) ? (p as ProviderId) : p === 'simplelogin' ? 'custom:simplelogin' : 'other';
}
