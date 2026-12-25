import { describe, expect, it } from 'vitest';
import { pendingNotes, readGuestNotes, withoutHeld } from './guestNotes';
import { planPush } from './syncCore';

const local = { 'entry/g1': { value: 58 }, 'food/f1': { name: 'Pain' }, 'item/i1': { name: 'Stylo' } };

describe('notes made without an account', () => {
  it('wait for an answer until it is settled for that account', () => {
    expect(pendingNotes({ kept: [] }, 'u', local, false)).toEqual(['entry/g1', 'food/f1']);
    expect(pendingNotes({ owner: 'u', kept: [] }, 'u', local, false)).toEqual([]);
    expect(pendingNotes({ owner: 'other', kept: [] }, 'u', local, false)).toHaveLength(2);
    expect(pendingNotes({ kept: [] }, 'u', local, true)).toEqual([]);
    // Asked, not answered, and the stock has synced since: still waiting.
    expect(pendingNotes({ asking: 'u', kept: [] }, 'u', local, true)).toHaveLength(2);
    expect(pendingNotes({ kept: ['entry/g1', 'food/f1'] }, 'u', local, false)).toEqual([]);
  });

  it('are not sent while held, and are never turned into deletions', () => {
    const held = ['entry/g1', 'food/f1'];
    expect(planPush(withoutHeld(local, held, {}), {}, 'now').rows.map((r) => r.id)).toEqual(['i1']);
    const known = planPush(local, {}, 'now').known;
    expect(planPush(withoutHeld(local, held, known), known, 'now').rows).toEqual([]);
  });

  it('reads a broken record as nothing settled', () => {
    expect(readGuestNotes('{')).toEqual({ kept: [] });
    expect(readGuestNotes(JSON.stringify({ owner: 'u', kept: ['entry/a', 2] }))).toEqual({ owner: 'u', kept: ['entry/a'] });
  });
});
