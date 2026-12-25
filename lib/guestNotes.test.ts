import { describe, expect, it } from 'vitest';
import { answered, forgetAccount, type GuestNotes, NO_NOTES, readGuestNotes, signedIn, signedOut, withoutHeld } from './guestNotes';
import { planPush } from './syncCore';

const local = { 'entry/g1': { value: 58 }, 'food/f1': { name: 'Pain' }, 'item/i1': { name: 'Stylo' } };
const more = { ...local, 'entry/g2': { value: 90 } };
const guest = NO_NOTES;

describe('notes made without an account', () => {
  it('wait for an answer until it is given', () => {
    const first = signedIn(guest, 'u', local, false);
    expect(first.ask).toEqual(['entry/g1', 'food/f1']);
    // Asked, not answered, and the stock has synced since: still waiting.
    expect(signedIn(first.state, 'u', local, true).ask).toEqual(first.ask);
    const left = answered(first.state, 'u', first.ask, false);
    expect(signedIn(left, 'u', local, true)).toMatchObject({ ask: [], held: ['entry/g1', 'food/f1'] });
    expect(signedIn(left, 'other', local, false)).toMatchObject({ ask: [], held: ['entry/g1', 'food/f1'] });
    expect(signedIn(answered(first.state, 'u', first.ask, true), 'u', local, true)).toMatchObject({ ask: [], held: [] });
  });

  it('the question does not take in what is noted signed in after it appears', () => {
    const first = signedIn(guest, 'u', local, false);
    const later = signedIn(first.state, 'u', more, true);
    expect(later.ask).toEqual(['entry/g1', 'food/f1']);
    expect(later.held).not.toContain('entry/g2');
    expect(answered(later.state, 'u', later.ask, false).kept).not.toContain('entry/g2');
  });

  it('someone already signed in before this existed is not asked about their own log', () => {
    expect(signedIn(null, 'u', local, false)).toMatchObject({ ask: [], held: [] });
  });

  it('after signing out with the data kept, only what is noted since is asked about', () => {
    const out = signedOut(signedIn(null, 'u', local, false).state, local);
    expect(signedIn(out, 'u', local, true).ask).toEqual([]);
    expect(signedIn(out, 'u', more, true)).toMatchObject({ ask: ['entry/g2'], held: ['entry/g2'] });
    // Another account is asked about the guest note only, and never gets the first one's.
    expect(signedIn(out, 'v', more, false)).toMatchObject({ ask: ['entry/g2'], held: ['entry/g1', 'food/f1', 'entry/g2'] });
  });

  it('a deleted account no longer owns its notes: the next one is asked about them', () => {
    const out = signedOut(signedIn(null, 'u', local, false).state, local);
    expect(signedIn(out, 'v', local, false)).toMatchObject({ ask: [], held: ['entry/g1', 'food/f1'] });
    expect(signedIn(forgetAccount(out, 'u'), 'v', local, false).ask).toEqual(['entry/g1', 'food/f1']);
  });

  it('a question left unanswered at sign-out is put again', () => {
    const out = signedOut(signedIn(guest, 'u', local, false).state, local);
    expect(signedIn(out, 'v', local, false).ask).toEqual(['entry/g1', 'food/f1']);
  });

  it('are not sent while held, and are never turned into deletions', () => {
    const held = ['entry/g1', 'food/f1'];
    expect(planPush(withoutHeld(local, held, {}), {}, 'now').rows.map((r) => r.id)).toEqual(['i1']);
    const known = planPush(local, {}, 'now').known;
    expect(planPush(withoutHeld(local, held, known), known, 'now').rows).toEqual([]);
  });

  it('reads a missing record as none, and a broken one as nothing settled', () => {
    expect(readGuestNotes(null)).toBeNull();
    expect(readGuestNotes('{')).toEqual(NO_NOTES);
    const kept: Partial<GuestNotes> = { owner: 'u', kept: ['entry/a', 2 as unknown as string] };
    expect(readGuestNotes(JSON.stringify(kept))).toMatchObject({ owner: 'u', kept: ['entry/a'], of: {} });
  });
});
