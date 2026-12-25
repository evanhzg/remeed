// PR8's stock findings and the late-tick follow-up, replayed on the stores and pure functions.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from './predict';
import type { Reminder } from './reminders';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
const { useStore } = await import('./store');
const { useReminders } = await import('./remindersStore');
const { completeReminder } = await import('./consumeActions');
const { planAction } = await import('./reminderAction');
const { usageFromNow, defaultMinQty, intakeReminders, nextIntakes, upcomingIntakes, dayOf } = await import('./itemTypes');
const { reconcileIntakes } = await import('./intakes');
const { groupStock, searchStock } = await import('./stockView');
const { status } = await import('./predict');
const { mergeItem } = await import('./syncCore');

const at = (s: string) => new Date(s).getTime();
const item = (o: Partial<Item> & { id: string }): Item => ({ name: o.id, icon: 'cube', unit: 'u', qty: 10, minQty: 1, leadDays: 7, createdAt: at('2026-12-01T10:00'), ...o });

describe('a late tick after the daily use changed (F-17)', () => {
  // 15 written on the 25th at 09:00 from the estimate, the dose becoming 2: the 24th's 23:00 is in it.
  const med = item({ id: 'i', type: 'medication', unit: 'comprimés', qty: 15, countedAt: at('2026-12-25T09:00'), coveredTo: at('2026-12-25T00:00') });
  const r: Reminder = { id: 'r', kind: 'custom', title: 'Cp', time: '23:00', everyDays: 1, enabled: true, itemId: 'i', uses: 2 };

  beforeEach(() => {
    useStore.setState({ items: [med], moves: [] });
    useReminders.setState({ reminders: [r] });
  });

  it('does not take it again in the app, and still marks the ring done', () => {
    const done = completeReminder(r, at('2026-12-24T23:00'));
    expect(done.move).toBeNull();
    expect(useStore.getState().items[0].qty).toBe(15);
    expect(useReminders.getState().reminders[0].lastDone).toBeDefined();
  });

  it('takes a ring that came after the count', () => {
    expect(completeReminder(r, at('2026-12-25T23:00')).move).not.toBeNull();
    expect(useStore.getState().items[0].qty).toBe(13);
  });

  it('does not take it again from a notification', () => {
    const zone = process.env.TZ;
    process.env.TZ = 'UTC';
    try {
      const paris = (iso: string) => Date.parse(`${iso}+01:00`);
      const now = paris('2026-12-25T00:30:00');
      const counted = { ...med, coveredTo: now - 10 * 60_000 };
      const res = planAction({
        action: 'done',
        claims: { r: 'r', d: '2026-12-24', o: '2026-12-24 23:00', t: paris('2026-12-24T23:00:00') },
        now,
        tz: 'Europe/Paris',
        reminder: r,
        items: [counted],
        moves: [],
        moveId: 'm',
      });
      expect(res.status === 'ok' && res.writes.map((w) => w.store)).toEqual(['reminder']);
    } finally {
      process.env.TZ = zone;
    }
  });
});

describe('what a saved quantity covers (review F-1)', () => {
  const r: Reminder = { id: 'r', kind: 'custom', title: 'Cp', time: '23:00', everyDays: 1, enabled: true, itemId: 'i', uses: 1 };
  const details = { dose: 1, doseUnit: 'comprimé', times: ['23:00'] };
  const med = (o: Partial<Item> = {}) => item({ id: 'i', type: 'medication', unit: 'comprimés', qty: 15, usagePerDay: 1, details, ...o });
  const stored = () => useStore.getState().items[0];
  const edit = (patch: Partial<Item>, now: string) => useStore.getState().update('i', usageFromNow(stored(), patch, [], useStore.getState().moves, at(now)));
  const start = (it: Item) => {
    useStore.setState({ items: [it], moves: [] });
    useReminders.setState({ reminders: [r] });
  };

  it('takes last night’s dose after a strength is typed: the count never had it', () => {
    start(med({ usagePerDay: undefined, details: { ...details, dose: 500, doseUnit: 'mg' } }));
    edit({ details: { ...details, dose: 500, doseUnit: 'mg', strength: 500 }, usagePerDay: 1 }, '2026-12-25T09:00');
    completeReminder(r, at('2026-12-24T23:00'));
    expect(stored().qty).toBe(14);
  });

  it('takes a dose ticked after a count and a dose change of the same morning', () => {
    start(med());
    vi.useFakeTimers({ now: at('2026-12-25T07:00') });
    useStore.getState().recount('i', 15);
    vi.useRealTimers();
    edit({ details: { ...details, dose: 2 }, usagePerDay: 2 }, '2026-12-25T09:00');
    completeReminder(r, at('2026-12-25T08:00'));
    expect(stored().qty).toBe(14);
  });

  it('skips a ring of a past day once the estimate is saved as the count', () => {
    start(med({ countedAt: at('2026-12-20T09:00') }));
    edit({ details: { ...details, dose: 2 }, usagePerDay: 2 }, '2026-12-25T09:00');
    const qty = stored().qty;
    expect(completeReminder(r, at('2026-12-24T23:00')).move).toBeNull();
    expect(stored().qty).toBe(qty);
  });

  it('skips this morning’s dose too when the old count was later in the day (F-6)', () => {
    start(med({ countedAt: at('2026-12-20T09:00') }));
    edit({ details: { ...details, dose: 2 }, usagePerDay: 2 }, '2026-12-25T09:00');
    expect(stored().qty).toBe(10);
    expect(completeReminder(r, at('2026-12-25T08:00')).move).toBeNull();
    // Tonight's is not in it.
    expect(completeReminder({ ...r, id: 'r2' }, at('2026-12-25T23:00')).move).not.toBeNull();
  });

  it('forgets what an undone recount covered', () => {
    start(med());
    const id = useStore.getState().recount('i', 10);
    expect(stored().coveredTo).toBeDefined();
    useStore.getState().undoMoves([id]);
    expect(stored().coveredTo).toBeUndefined();
  });

  it('keeps the wider cover when two devices wrote one', () => {
    expect(mergeItem({ qty: 9, coveredTo: 1 }, { qty: 9, coveredTo: 5 }, { qty: 9, coveredTo: 3 }).coveredTo).toBe(5);
    expect(mergeItem({ qty: 9, coveredTo: 1 }, { qty: 9, coveredTo: 3 }, { qty: 9, coveredTo: 5 }).coveredTo).toBe(5);
  });
});

describe('the minimum a new item starts with (R044)', () => {
  const low = (qty: number, minQty: number) => status(item({ id: 'x', qty, minQty }), at('2026-12-25T10:00')).reason === 'low';

  it('2 insulin vials are not low, 1 is', () => {
    const min = defaultMinQty('insulin', { format: 'vial', unitsPerContainer: 1000 }, 'flacons');
    expect([low(2, min), low(1, min)]).toEqual([false, true]);
  });

  it('3 injection pens taken every two weeks are not low', () => {
    const min = defaultMinQty('medication', { dose: 1, doseUnit: 'stylo', times: ['20:00'], everyDays: 14 }, 'stylos');
    expect(min).toBe(1);
    expect(low(3, min)).toBe(false);
  });

  it('keeps about a week of a daily medicine', () => {
    expect(defaultMinQty('medication', { dose: 1, doseUnit: 'comprimé', times: ['08:00'] }, 'comprimés')).toBe(7);
    expect(defaultMinQty('medication', { dose: 2, doseUnit: 'comprimé', times: ['08:00', '20:00'] }, 'comprimés')).toBe(28);
    // A dose that can't be converted takes one each time.
    expect(defaultMinQty('medication', { dose: 40, doseUnit: 'mg', times: ['08:00'], everyDays: 7 }, 'stylos')).toBe(1);
  });
});

describe('a cycle that started another day (R077)', () => {
  const details = { dose: 1, doseUnit: 'stylo', times: ['20:00'], everyDays: 14 };
  const now = at('2026-12-25T10:00');
  const shot = item({ id: 'h', name: 'Humira', type: 'medication', unit: 'stylos', createdAt: now, details });
  const days = (list: number[]) => list.map(dayOf);
  const rems = (startDay: string): Reminder[] => intakeReminders(shot, { ...details, startDay }, [], now, now).map((r, n) => ({ ...r, id: `r${n}` }));

  it('counts from the last dose given', () => {
    expect(days(nextIntakes({ ...details, startDay: '2026-12-15' }, now, now, 2))).toEqual(['2026-12-29', '2027-01-12']);
    expect(rems('2026-12-15')[0].nextDue).toBe('2026-12-29');
  });

  it('shows nothing before a start still to come', () => {
    expect(days(nextIntakes({ ...details, startDay: '2027-02-01' }, now, now, 2))).toEqual(['2027-02-01', '2027-02-15']);
  });

  it('shows on the item the date moved on the reminder', () => {
    const moved = rems('2026-12-15').map((r) => ({ ...r, nextDue: '2027-01-02' }));
    expect(days(upcomingIntakes(shot, moved, now, 2))).toEqual(['2027-01-02', '2027-01-16']);
  });

  it('moves the reminder when the date is changed on the item, and only then', () => {
    const med = { name: 'Humira', unit: 'stylos', details: { ...details, startDay: '2026-12-29' } };
    const mine = rems('2026-12-15');
    expect(reconcileIntakes(shot, med, med, mine, now).update).toEqual([]);
    const c = reconcileIntakes(shot, med, { ...med, details: { ...med.details, startDay: '2027-01-02' } }, mine, now);
    expect(c.update).toEqual([{ id: 'r0', patch: { everyDays: 14, nextDue: '2027-01-02' } }]);
  });
});

describe('a long stock (R018)', () => {
  const items = [
    item({ id: 'a', name: 'Confiture', expiresAt: at('2027-06-30T23:59') }),
    item({ id: 'b', name: 'Épinards', category: 'Congélateur' }),
    item({ id: 'c', name: 'Riz', brand: 'Taureau Ailé', expiresAt: at('2027-01-31T23:59') }),
  ];
  const ids = (list: Item[]) => list.map((i) => i.id);

  it('is searched by name, brand or category, accents aside', () => {
    expect(ids(searchStock(items, 'epin'))).toEqual(['b']);
    expect(ids(searchStock(items, 'aile riz'))).toEqual(['c']);
    expect(ids(searchStock(items, 'congel'))).toEqual(['b']);
    expect(ids(searchStock(items, '  '))).toEqual(['a', 'b', 'c']);
  });

  it('sorts by expiry (none last) and by name', () => {
    expect(ids(groupStock(items, 'expiry')[0].items)).toEqual(['c', 'a', 'b']);
    expect(ids(groupStock(items, 'name')[0].items)).toEqual(['a', 'b', 'c']);
  });
});
