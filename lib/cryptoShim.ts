// What the app and Supabase use of the browser's `crypto`, given by the phone's own (expo-crypto):
// random bytes, ids and SHA-256. Without it, sign-in with Google would fall back to a weaker proof
// and a chat message couldn't be written.

type Phone = {
  getRandomValues: <T extends Uint8Array>(a: T) => T;
  randomUUID: () => string;
  digest: (algorithm: never, data: BufferSource) => Promise<ArrayBuffer>;
};

/** Adds only what is missing: a later React Native may bring its own. */
export function addCrypto(to: object, phone: Phone) {
  const g = to as { crypto?: Record<string, unknown> };
  const has = g.crypto ?? {};
  const digest = (algorithm: string | { name: string }, data: BufferSource) => {
    const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
    if (name.toUpperCase() !== 'SHA-256') return Promise.reject(new Error(`crypto: ${name} is not there on a phone`));
    return phone.digest('SHA-256' as never, data);
  };
  const crypto = {
    ...has,
    getRandomValues: has.getRandomValues ?? phone.getRandomValues,
    randomUUID: has.randomUUID ?? phone.randomUUID,
    subtle: has.subtle ?? { digest },
  };
  Object.defineProperty(g, 'crypto', { value: crypto, configurable: true, writable: true });
}
