import { describe, expect, it } from 'vitest';
import { DAY_MS, type Item, effectiveUsage, fill, sortByUrgency, status } from './predict';

const NOW = Date.UTC(2026, 11, 12);
const base = (o: Partial<Item>): Item => ({
  id: 'x', name: 'x', icon: 'cube', unit: 'u', qty: 10, minQty: 0, leadDays: 3, createdAt: NOW, ...o,
});

describe('effectiveUsage', () => {
  it('prefers usagePerDay', () => expect(effectiveUsage({ usagePerDay: 2, changeEveryDays: 14 })).toBe(2));
  it('derives from change cycle', () => expect(effectiveUsage({ changeEveryDays: 4 })).toBe(0.25));
  it('returns null when unknown', () => expect(effectiveUsage({})).toBeNull());
});

describe('status', () => {
  it('is ok with plenty of stock', () => {
    const s = status(base({ qty: 30, usagePerDay: 1 }), NOW);
    expect(s.level).toBe('ok');
    expect(s.daysLeft).toBe(30);
    expect(s.runOutAt).toBe(NOW + 30 * DAY_MS);
    expect(s.alertAt).toBe(NOW + 27 * DAY_MS);
  });

  it('is soon inside the lead window', () => {
    const s = status(base({ qty: 2, usagePerDay: 1, leadDays: 3 }), NOW);
    expect(s).toMatchObject({ level: 'soon', reason: 'runout' });
  });

  it('is now when empty', () => {
    expect(status(base({ qty: 0, usagePerDay: 1 }), NOW).level).toBe('now');
    expect(status(base({ qty: 0 }), NOW)).toMatchObject({ level: 'now', reason: 'low' });
  });

  it('flags low stock without usage info', () => {
    expect(status(base({ qty: 2, minQty: 2 }), NOW)).toMatchObject({ level: 'soon', reason: 'low' });
  });

  it('tracks change cycles (CGM every 14 days)', () => {
    const it14 = base({ qty: 5, changeEveryDays: 14, lastChangedAt: NOW - 12 * DAY_MS, leadDays: 2 });
    const s = status(it14, NOW);
    expect(s.nextChangeAt).toBe(NOW + 2 * DAY_MS);
    expect(s.level).toBe('ok'); // change warning is ≤ 1 day, not leadDays
    expect(status(it14, NOW + 1.5 * DAY_MS)).toMatchObject({ level: 'soon', reason: 'change' });
    expect(status(it14, NOW + 2 * DAY_MS)).toMatchObject({ level: 'now', reason: 'change' });
  });

  it('a fresh short cycle is not flagged (pump site every 3 days, lead 7)', () => {
    const site = base({ qty: 10, minQty: 3, changeEveryDays: 3, lastChangedAt: NOW, leadDays: 7 });
    expect(status(site, NOW).level).toBe('ok');
    expect(status(site, NOW + 2.5 * DAY_MS)).toMatchObject({ level: 'soon', reason: 'change' });
  });

  it('warns for stock run-out using leadDays even on change items', () => {
    const site = base({ qty: 4, minQty: 0, changeEveryDays: 3, lastChangedAt: NOW, leadDays: 15 });
    expect(status(site, NOW)).toMatchObject({ level: 'soon', reason: 'runout' }); // the one in place (3 days) + 4 spares (12 days)
  });

  it('uses the earliest of run-out, change and expiry', () => {
    const s = status(base({ qty: 100, usagePerDay: 1, expiresAt: NOW + 5 * DAY_MS, leadDays: 7 }), NOW);
    expect(s.dueAt).toBe(NOW + 5 * DAY_MS);
    expect(s).toMatchObject({ level: 'soon', reason: 'expiry' });
  });

  it('treats negative quantities as zero', () => {
    expect(status(base({ qty: -3, usagePerDay: 1 }), NOW).daysLeft).toBe(0);
  });
});

describe('fill & sort', () => {
  it('fill is within 0..1', () => {
    expect(fill(base({ qty: 1000, usagePerDay: 1 }), NOW)).toBe(1);
    expect(fill(base({ qty: 0, usagePerDay: 1 }), NOW)).toBe(0);
  });
  it('sorts most urgent first', () => {
    const a = base({ id: 'a', qty: 50, usagePerDay: 1 });
    const b = base({ id: 'b', qty: 0, usagePerDay: 1 });
    const c = base({ id: 'c', qty: 2, usagePerDay: 1 });
    expect(sortByUrgency([a, b, c], NOW).map((i) => i.id)).toEqual(['b', 'c', 'a']);
  });
});
