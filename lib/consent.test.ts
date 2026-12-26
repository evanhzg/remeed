import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { afterWithdrawal, answerOf, CONSENT_VERSION, type ConsentState, mayInterrupt, readState } from './consent';
import { missingHere, planPush, type Row } from './syncCore';

const state = (p: Partial<ConsentState> = {}): ConsentState => ({ given: null, version: null, at: null, withdrawn_at: null, stored: false, ...p });

describe('the gate', () => {
  it('opens only on a yes to the present text', () => {
    expect(answerOf(state())).toBe('ask');
    expect(answerOf(state({ stored: true }))).toBe('ask');
    expect(answerOf(state({ given: true, version: CONSENT_VERSION }))).toBe('yes');
    expect(answerOf(state({ given: false, version: CONSENT_VERSION }))).toBe('no');
  });
  it('asks again after a new text, but never someone who said no', () => {
    expect(answerOf(state({ given: true, version: 1 }), 2)).toBe('ask');
    expect(answerOf(state({ given: true, version: null }), 1)).toBe('ask');
    expect(answerOf(state({ given: false, version: 1 }), 2)).toBe('no');
  });
  it('takes nothing for an answer that is not one', () => {
    for (const v of [null, undefined, [], {}, 'yes', { given: 'true' }, { given: 1 }, { version: 1 }]) expect(readState(v)).toBeNull();
    expect(readState({ given: true, version: 1, at: 'x', withdrawn_at: null, stored: true })).toEqual({ given: true, version: 1, at: 'x', withdrawn_at: null, stored: true });
  });
});

describe('after a no', () => {
  const meta = { userId: 'a', known: { 'item/1': 'h' } as Record<string, string>, cursor: '2026-12-01' as string | null, w: null as string | null };
  it('a device that had synced sends everything again once agreed, and deletes nothing', () => {
    const next = afterWithdrawal(meta, state({ given: true, version: 1, withdrawn_at: '2026-12-30T10:00:00Z' }));
    expect(next).toEqual({ userId: 'a', known: {}, cursor: null, w: '2026-12-30T10:00:00Z' });
    const { rows } = planPush({ 'item/2': { id: '2' } }, next.known, 'now');
    expect(rows).toEqual([{ store: 'item', id: '2', data: { id: '2' }, deleted: false, updated_at: 'now' }]);
  });
  it('changes nothing for who never said no, or already took it into account', () => {
    expect(afterWithdrawal(meta, state({ given: true, version: 1 }))).toBe(meta);
    const known = { ...meta, w: 't' };
    expect(afterWithdrawal(known, state({ withdrawn_at: 't' }))).toBe(known);
    // A state from before this version has no `w`.
    const old: { known: Record<string, string>; cursor: string | null; w?: string | null } = { known: {}, cursor: 'c' };
    expect(afterWithdrawal(old, state())).toBe(old);
  });
});

describe('the copy kept here before anything is erased', () => {
  const row = (store: Row['store'], id: string, deleted = false): Row => ({ store, id, data: deleted ? null : { id }, deleted, updated_at: 't' });
  it('notices what did not find its place', () => {
    expect(missingHere({ 'item/1': {} }, {}, [row('item', '1'), row('entry', '2'), row('entry', '3', true)])).toEqual(['entry/2']);
  });
  it('accepts what was deleted here, and settings this version replaces', () => {
    expect(missingHere({}, { 'item/1': 'h' }, [row('item', '1'), row('settings', 'x')])).toEqual([]);
  });
});

describe('where the question shows', () => {
  it('never over an invitation, a ring or the space of someone else', () => {
    for (const p of ['/join', '/connect', '/welcome', '/auth', '/due', '/circle/x', '/thread/reminder:1', '/legal', '/consent', '/emergency']) expect(mayInterrupt(p)).toBe(false);
    for (const p of ['/', '/stock', '/settings/account', '/plan']) expect(mayInterrupt(p)).toBe(true);
  });
});

describe('nothing goes around it', () => {
  // Every place of the app that writes to the server. A new one fails here until someone decides how it is gated.
  it('knows every write the app makes', () => {
    const found = readdirSync('lib').filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).flatMap((f) => {
      const text = readFileSync(`lib/${f}`, 'utf8');
      const writes = [...text.matchAll(/from\('(\w+)'\)\s*\.(insert|upsert|update)\(/g)].map((m) => `${f} ${m[1]}.${m[2]}`);
      const calls = [...text.matchAll(/\.(?:rpc|invoke)\('(\w+)'/g)].map((m) => `${f} ${m[1]}()`);
      return [...writes, ...calls];
    });
    expect([...new Set(found)].sort()).toEqual([
      'carelink.ts carelink()', // requireConsent, except to disconnect
      'checkinApi.ts checkin_answer()', // how I am: requireConsent, and the database checks
      'checkinApi.ts checkin_arrived()', // the question is on my screen: not health
      'checkinApi.ts checkin_ask()', // a question says nothing about anyone's health; the answer rests on their consent
      'checkinApi.ts checkin_helpers.insert', // requireConsent
      'checkinApi.ts checkin_mutes.insert', // a choice of notifications: not health data
      'checkinApi.ts checkin_tell()', // requireConsent
      'checkinApi.ts checkin_unreached()', // reads
      'checkinApi.ts circle_silent()', // reads
      'circleApi.ts circle()', // creating an invitation: requireConsent; joining: the owner's consent
      'circleApi.ts mark_seen()', // when I last opened someone's space: about the visit, not health; said on the page
      'circleApi.ts message_flag()', // two flags on a stored message
      'circleApi.ts message_marks.insert', // in one's own space: requireConsent
      'circleApi.ts messages.insert', // the same
      'circleApi.ts messages.update', // words of a stored message; the database checks
      'circleApi.ts profiles.insert', // the account: name and colour
      'circleApi.ts profiles.update',
      'circleApi.ts records.update', // a list entry in a space shared with me, only while it is still there; the database checks
      'circleApi.ts records.upsert', // into the space of someone who agreed; the database checks
      'circleApi.ts send_photo()', // in one's own space: requireConsent
      'circleApi.ts shares.update', // narrower or wider, on a share that exists
      'circleApi.ts thread_follows.insert', // in one's own space: requireConsent
      'circleRelationsApi.ts circle_relations.upsert', // my own words for someone already linked to me (a relation, a name): no health data, no consent needed, gone with the link
      'circleRelationsApi.ts invites.update', // the same words on an invitation, which itself needed consent
      'connectApi.ts connect_accept()', // the receiver's yes: about joining, not their health
      'connectApi.ts connect_ask()', // sharing one's space: requireConsent, and the database checks
      'connectApi.ts connect_block()', // who may not reach me this way
      'connectApi.ts connect_blocked()', // reads
      'connectApi.ts connect_confirm()', // creates the share: requireConsent, and the database checks
      'connectApi.ts connect_end()',
      'connectApi.ts connect_find()', // a position, rounded, used for the search and not kept
      'connectApi.ts connect_set_tag()', // the account: like the name
      'connectApi.ts connect_start()', // available for 5 minutes, with a rounded position if asked for at the tap
      'connectApi.ts connect_state()', // reads
      'connectApi.ts connect_stop()',
      'connectApi.ts connect_unblock()',
      'consentStore.ts consent_give()',
      'consentStore.ts consent_state()',
      'consentStore.ts consent_withdraw()',
      'designStore.ts design()', // the plan and its payment
      'designStore.ts design_state()',
      'householdApi.ts stock_change()', // someone else's stock, or one's own: a record, the database checks the owner's consent
      'householdApi.ts stock_edit()', // the same
      'mayStore.ts storage_allowed_among()', // asked by the server functions
      'meedsStore.ts meeds_open()', // which decoration was opened: like the plan, nothing of health
      'meedsStore.ts meeds_sync()', // numbers per day, only after a yes (e2e/meeds.e2e.ts); the database checks too
      'onlineCopy.ts export_photo()', // reads
      'onlineCopy.ts export_stored()',
      'push.ts push()', // a test ring to devices already stored
      'push.ts push_subscriptions.update', // the address of a device: not health data, no consent needed
      'push.ts push_subscriptions.upsert',
      'sensor.ts sensor()', // requireConsent, except to disconnect
      'sync.ts account()', // deletes the account
      'sync.ts records.upsert', // after the server said yes in the same run
      'sync.ts stock_push()', // the same
      // Meed Tutors (docs/TUTORS.md): who is responsible for a minor, and codes. A child under 15 is stored online with
      // their tutor's recorded yes, checked by the database in the same call.
      'tutorApi.ts account()', // deletes a Meedling's account, twice confirmed
      'tutorApi.ts adult_answer()',
      'tutorApi.ts child_link_start()',
      'tutorApi.ts meedling_code()',
      'tutorApi.ts minor_age()', // reads
      'tutorApi.ts minor_consent()', // the answer itself
      'tutorApi.ts minor_delete_ask()',
      'tutorApi.ts minor_delete_cancel()',
      'tutorApi.ts minor_delete_confirm()',
      'tutorApi.ts minor_own_yes()', // the answer itself
      'tutorApi.ts tutor_code_accept()',
      'tutorApi.ts tutor_code_cancel()',
      'tutorApi.ts tutor_code_confirm()',
      'tutorApi.ts tutor_code_state()', // reads
      'tutorApi.ts tutor_invite()',
      'tutorApi.ts tutor_leave()',
      'tutorApi.ts tutors()', // makes a Meedling's account, or opens it with a code
      'tutorApi.ts tutors_open()', // reads
      'tutorApi.ts tutors_state()', // reads
      'widget.ts widget_tokens.insert', // requireConsent
    ]);
  });
});

describe('the text', () => {
  it('is the one people agreed to: another meaning needs another CONSENT_VERSION', async () => {
    const { consentEn, consentFr } = await import('./consentText');
    const print = createHash('sha256').update(JSON.stringify([consentFr.terms, consentEn.terms])).digest('hex').slice(0, 16);
    expect({ version: CONSENT_VERSION, print }).toEqual({ version: 1, print: 'd8332e5a065a9bff' });
  });
});
