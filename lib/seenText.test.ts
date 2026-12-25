import { describe, expect, it, vi } from 'vitest';
import { lastSeen, type SeenRow, seenWords } from './seenText';

// A British device, whatever the machine running the tests is set to: dates follow the device's region.
vi.mock('./i18n', () => ({ isFr: false, dateLocale: 'en-GB', HM: { hour: '2-digit', minute: '2-digit' } }));

const { fr, en } = seenWords;
// Written without a zone: the device's own, like the calendar day shown.
const now = new Date('2026-12-23T16:00:00');
const at = (local: string) => new Date(local).toISOString();

describe('who saw what: the words', () => {
  it('say today, yesterday, then the date, with the time', () => {
    expect(fr.seen(at('2026-12-23T14:10:00'), now)).toBe("Vu aujourd’hui à 14:10");
    expect(fr.seen(at('2026-12-22T23:59:00'), now)).toBe('Vu hier à 23:59');
    expect(fr.seen(at('2026-12-03T09:05:00'), now)).toBe('Vu le 3 décembre à 09:05');
    expect(en.seen(at('2026-12-23T00:00:00'), now)).toBe('Seen today at 00:00');
    expect(en.seen(at('2026-12-22T08:30:00'), now)).toBe('Seen yesterday at 08:30');
    expect(en.seen(at('2026-12-03T09:05:00'), now)).toBe('Seen on 3 December at 09:05');
  });
  it('name the year when it is another one, and keep yesterday across it', () => {
    const january = new Date('2027-01-01T08:00:00');
    expect(fr.seen(at('2026-12-31T20:00:00'), january)).toBe('Vu hier à 20:00');
    expect(fr.seen(at('2026-12-30T20:00:00'), january)).toBe('Vu le 30 décembre 2026 à 20:00');
  });
  it('list a scope with its time, or say it has not been opened, without judging', () => {
    expect(fr.scope('Stock', at('2026-12-23T14:10:00'), now)).toBe("Stock : aujourd’hui à 14:10");
    expect(fr.scope('Listes', undefined, now)).toBe('Listes : pas encore ouvert');
    expect(en.scope('Lists', undefined, now)).toBe('Lists: not opened yet');
    expect(fr.never).toBe('Pas encore ouvert');
  });
  it('tell the member who sees it', () => {
    expect(fr.told('Ana')).toBe('Ana voit quand vous ouvrez son espace.');
    expect(en.told('Ana')).toBe('Ana can see when you open their space.');
  });
});

describe('who saw what: one person', () => {
  const rows: SeenRow[] = [
    { member_id: 'a', scope: 'stock', seen_at: '2026-12-20T10:00:00+00:00' },
    { member_id: 'a', scope: 'reminders', seen_at: '2026-12-22T10:00:00.5+00:00' },
    { member_id: 'a', scope: 'diabetes', seen_at: '2026-12-23T10:00:00+00:00' },
    { member_id: 'b', scope: 'stock', seen_at: '2026-12-23T11:00:00+00:00' },
  ];
  it('takes their latest among what is still shared', () => {
    expect(lastSeen(rows, 'a', ['reminders', 'stock', 'lists'])).toEqual({
      at: { reminders: '2026-12-22T10:00:00.5+00:00', stock: '2026-12-20T10:00:00+00:00' },
      latest: '2026-12-22T10:00:00.5+00:00',
    });
  });
  it('has nothing for someone who has not opened', () => {
    expect(lastSeen(rows, 'c', ['stock'])).toEqual({ at: {}, latest: null });
  });
});
