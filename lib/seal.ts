// Encryption of the sensor accounts' keys at rest (server functions): AES-GCM,
// with the key in the function's own secrets, so a copy of the database alone
// opens nothing. Web Crypto only, so that vitest runs it as is.

/** Unlike any token: Medtronic's refresh tokens start with "v1.". */
const PREFIX = 'sealed:1:';
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
const bytes = (s: string) => new TextEncoder().encode(s);

/** False for a value stored before encryption. */
export const isSealed = (s: string) => s.startsWith(PREFIX);

/** `secret`: 32 random bytes in base64. */
export function sealKey(secret: string | undefined): Promise<CryptoKey> {
  const raw = unb64(secret ?? '');
  if (raw.length !== 32) return Promise.reject(new Error('seal key missing'));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** `owner` is bound to the value: a row copied to another account doesn't open. */
export async function seal(key: CryptoKey, owner: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes(owner) }, key, bytes(text));
  return `${PREFIX}${b64(iv)}.${b64(new Uint8Array(data))}`;
}

export async function unseal(key: CryptoKey, owner: string, sealed: string): Promise<string> {
  const [iv, data] = sealed.slice(PREFIX.length).split('.').map(unb64);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: bytes(owner) }, key, data));
}
