// Consent to storing health data online: the rules, pure and unit-tested. The server keeps the
// answers (supabase/migrations/20261230000000_consent.sql) and refuses on its own; lib/consentStore.ts
// asks it, lib/sync.ts obeys.

/**
 * The text of app/consent.tsx (lib/consentText.ts). Raise it when the meaning changes: a new kind of
 * data, another purpose, host, country or reader. Those who agreed are then asked again; a correction
 * of style is not a new version. lib/consent.test.ts notices any change to the text.
 */
export const CONSENT_VERSION = 1;

/** What public.consent_state() answers. */
export type ConsentState = {
  given: boolean | null;
  version: number | null;
  at: string | null;
  /** The last time the person said no, even if they agreed again since. */
  withdrawn_at: string | null;
  /** Something of theirs is online. */
  stored: boolean;
};

/** yes: stored online. no: stays on the device, and nobody insists. ask: no answer to this text yet. */
export type Answer = 'yes' | 'no' | 'ask';

/** The server's words, or null when they aren't an answer (nothing is ever assumed from those). */
export function readState(v: unknown): ConsentState | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (!('given' in o) || !(o.given === null || typeof o.given === 'boolean')) return null;
  const text = (x: unknown) => (typeof x === 'string' ? x : null);
  return { given: o.given, version: typeof o.version === 'number' ? o.version : null, at: text(o.at), withdrawn_at: text(o.withdrawn_at), stored: o.stored === true };
}

export function answerOf(s: ConsentState, version = CONSENT_VERSION): Answer {
  if (s.given === null) return 'ask';
  // A new text is put again to those who agreed to the old one, never to those who said no.
  if (!s.given) return 'no';
  return (s.version ?? 0) >= version ? 'yes' : 'ask';
}

/**
 * The state of this device's sync, after a "no" since it last sent something: the server was emptied
 * then, so nothing is known to be there any more. Everything here is sent again, and what comes from
 * the account is merged; nothing is deleted on either side.
 */
export function afterWithdrawal<M extends { known: Record<string, string>; cursor: string | null; w?: string | null }>(meta: M, s: ConsentState): M {
  return (meta.w ?? null) === s.withdrawn_at ? meta : { ...meta, known: {}, cursor: null, w: s.withdrawn_at };
}

/** Screens the question never interrupts: an invitation, someone else's space, a reminder that rings, the tour (which asks by itself), reading the terms. */
const LEFT_ALONE = ['welcome', 'join', 'connect', 'meedling', 'tutors', 'auth', 'legal', 'consent', 'circle', 'thread', 'allwell', 'due', 'emergency', 'log', 'check', 'add', 'reminder'];
export const mayInterrupt = (path: string) => !LEFT_ALONE.includes(path.split('/')[1] ?? '');
