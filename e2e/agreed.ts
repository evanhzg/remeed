/** What the pretend servers answer to `consent_state` (app/consent.tsx): this account agreed to online storage. */
export const CONSENT_STATE = '/rest/v1/rpc/consent_state';
export const AGREED = { given: true, version: 1, at: '2026-12-01T08:00:00Z', withdrawn_at: null, stored: true };
/** Never answered, nothing online. */
export const UNANSWERED = { given: null, version: null, at: null, withdrawn_at: null, stored: false };
