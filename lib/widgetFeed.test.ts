// The widget function runs in UTC; so do these tests.
process.env.TZ = 'UTC';

import { describe, expect, it } from 'vitest';
import type { Entry } from './diabetes';
import type { Item } from './predict';
import type { Reminder } from './reminders';
import { buildFeed, type FeedInput } from './widgetFeed';

const paris = (iso: string) => Date.parse(`${iso}+01:00`);
const iso = (s: string) => new Date(paris(s)).toISOString();
const NOW = paris('2026-12-16T18:00:00');
const basal: Reminder = { id: 'b', kind: 'basal', title: 'Insuline lente', time: '21:00', everyDays: 1, enabled: true };
const input = (p: Partial<FeedInput>): FeedInput => ({ now: NOW, tz: 'Europe/Paris', lang: 'fr', reminders: [], entries: [], items: [], readings: [], ...p });
const reading = (s: string, value: number) => ({ id: `cl-${s}`, at: iso(s), value });

describe('glucose', () => {
  it('prefers the newest of sensor and log, with a sensor arrow', () => {
    const f = buildFeed(
      input({
        readings: [reading('2026-12-16T17:40:00', 120), reading('2026-12-16T17:50:00', 135), reading('2026-12-16T17:55:00', 140)],
        entries: [{ id: 'm', at: iso('2026-12-16T17:30:00'), kind: 'glucose', value: 200 } as Entry],
      }),
    );
    expect(f.glucose).toEqual({ text: '140', unit: 'mg/dL', arrow: '↗', range: 'in', minutes: 5, sensor: true });
  });

  it('shows a fingerstick in mmol/L and nothing when older than 12 h', () => {
    const e = { id: 'm', at: iso('2026-12-16T17:00:00'), kind: 'glucose', value: 60 } as Entry;
    const f = buildFeed(input({ entries: [e], settings: { unit: 'mmol/L' } }));
    expect(f.glucose).toMatchObject({ text: '3.3', unit: 'mmol/L', range: 'low', minutes: 60, sensor: false });
    expect(buildFeed(input({ entries: [{ ...e, at: iso('2026-12-16T05:00:00') }] })).glucose).toBeNull();
  });
});

describe('basal and what is next', () => {
  it('says when basal is due, Paris time, until it is logged', () => {
    expect(buildFeed(input({ reminders: [basal] })).basal).toEqual({ done: false, due: '21:00' });
    const dose = { id: 'd', at: iso('2026-12-16T00:30:00'), kind: 'insulin', insulin: 'basal', value: 18 } as Entry;
    expect(buildFeed(input({ reminders: [basal], entries: [dose] })).basal).toEqual({ done: true });
  });

  it('names whom an appointment is for after the practitioner', () => {
    const appt: Reminder = { id: 'a', kind: 'appointment', title: 'Vétérinaire', at: iso('2026-12-17T14:30:00'), enabled: true, for: { id: 'pf', name: 'Filou', color: '#d0704a' } };
    expect(buildFeed(input({ reminders: [appt] })).next[0].title).toBe('Vétérinaire · Filou');
  });

  it('lists an appointment tomorrow with its time and practitioner, not the basal routine', () => {
    const appt: Reminder = { id: 'a', kind: 'appointment', title: 'Psychiatre', practitioner: 'Dr X', at: iso('2026-12-17T14:30:00'), enabled: true };
    expect(buildFeed(input({ reminders: [basal, appt] })).next).toEqual([{ title: 'Psychiatre · Dr X', when: 'Demain 14:30', late: false }]);
  });
});

describe('stock', () => {
  it('lists items running out, most urgent first', () => {
    const base = { icon: 'cube', unit: 'pcs', leadDays: 7, createdAt: NOW, minQty: 0 };
    const items: Item[] = [
      { ...base, id: 's', name: 'Bandelettes', qty: 20, usagePerDay: 4, type: 'supply' },
      { ...base, id: 'n', name: 'Aiguilles', qty: 0, usagePerDay: 4, type: 'supply' },
      { ...base, id: 'ok', name: 'Plein', qty: 500, usagePerDay: 1, type: 'supply' },
    ];
    expect(buildFeed(input({ items })).stock).toEqual([
      { name: 'Aiguilles', text: 'épuisé', now: true },
      { name: 'Bandelettes', text: '~5 j', now: false },
    ]);
  });
});

describe('pump', () => {
  it('shows CareLink facts and flags a stale connection', () => {
    const f = buildFeed(
      input({ carelink: { status: 'connected', lastFetch: iso('2026-12-16T18:00:00'), lastReading: iso('2026-12-16T17:30:00'), reservoirUnits: 123.6, activeInsulin: 1.26 } }),
    );
    expect(f.pump).toEqual({ reservoir: 124, battery: undefined, sensorHours: undefined, iob: 1.3, stale: true });
    expect(buildFeed(input({})).pump).toBeNull();
  });
});

describe('sparkline', () => {
  it('keeps the last 3 h, one point per 5 minutes, 36 at most, oldest first', () => {
    const readings = Array.from({ length: 300 }, (_, i) => ({ id: `r${i}`, at: new Date(NOW - i * 60_000).toISOString(), value: 100 + (i % 50) }));
    const spark = buildFeed(input({ readings })).spark!;
    expect(spark).toHaveLength(36);
    expect(spark[0][0]).toBeGreaterThan(170);
    expect(spark[35][0]).toBeLessThan(5);
    expect(spark.every((p) => p[0] < 180)).toBe(true);
  });

  it('gives the share of the last day in range, only with enough readings', () => {
    // 288 readings over 24 h, a quarter of them high, then one from yesterday that doesn't count.
    const day = Array.from({ length: 288 }, (_, i) => ({ id: `r${i}`, at: new Date(NOW - i * 5 * 60_000).toISOString(), value: i % 4 === 0 ? 250 : 120 }));
    expect(buildFeed(input({ readings: [...day, reading('2026-12-15T12:00:00', 300)] })).tir).toBe(75);
    expect(buildFeed(input({ readings: day.slice(0, 20) })).tir).toBeUndefined();
    expect(buildFeed(input({ readings: day, prefs: { show: ['next'], look: 'auto' } })).tir).toBeUndefined();
  });

  it('does not call an hour-old sensor reading current, but still draws it', () => {
    const f = buildFeed(input({ readings: [reading('2026-12-16T17:00:00', 130)] }));
    expect(f.glucose).toBeNull();
    expect(f.spark).toEqual([[60, 130]]);
    expect(f.target).toEqual([70, 180]);
  });
});

describe('goal steps', () => {
  it('lists up to three steps due today or late, not done, of active goals', () => {
    const goal = { id: 'g', title: 'Courir', accent: 'blue' as const, createdAt: 1, updatedAt: 1 };
    const step = (id: string, due: string | undefined, extra = {}) => ({ id, goalId: 'g', title: id, kind: 'check' as const, due, createdAt: 1, updatedAt: 1, ...extra });
    const steps = [step('today', '2026-12-16'), step('late', '2026-12-10'), step('tomorrow', '2026-12-17'), step('done', '2026-12-16', { done: true }), step('undated', undefined)];
    expect(buildFeed(input({ goals: [goal], steps })).steps).toEqual([
      { title: 'late', late: true },
      { title: 'today', late: false },
    ]);
    expect(buildFeed(input({ goals: [{ ...goal, archived: true }], steps })).steps).toEqual([]);
  });
});

describe('what the person chose to show', () => {
  const appt: Reminder = { id: 'a', kind: 'appointment', title: 'Psychiatre', at: iso('2026-12-17T14:30:00'), enabled: true };
  const pen: Item = { id: 'n', name: 'Aiguilles', icon: 'cube', unit: 'pcs', leadDays: 7, createdAt: NOW, minQty: 0, qty: 0, usagePerDay: 4, type: 'supply' };
  const all = { reminders: [basal, appt], items: [pen], readings: [reading('2026-12-16T17:55:00', 140), reading('2026-12-16T17:50:00', 135)] };

  it('keeps showing everything to someone who never chose', () => {
    const f = buildFeed(input(all));
    expect(f.show).toEqual(['glucose', 'basal', 'pump', 'next', 'stock', 'steps']);
    expect(f.glucose?.text).toBe('140');
    expect(f.check).toBeUndefined();
  });
  it('leaves hidden data out of the answer, not just off the screen', () => {
    const f = buildFeed(input({ ...all, prefs: { show: ['stock'], look: 'dark' } }));
    expect(f).toMatchObject({ glucose: null, spark: [], next: [], pump: null, show: ['stock'], look: 'dark' });
    expect(JSON.stringify(f)).not.toContain('Psychiatre');
  });
  it('without diabetes: the check-in first, done or not, never what it says', () => {
    const care = { conditions: ['depression'], measures: ['mood'] };
    expect(buildFeed(input({ ...all, care })).show).toEqual(['check', 'next', 'stock', 'steps']);
    expect(buildFeed(input({ care, lastCheck: iso('2026-12-16T08:00:00') })).check).toEqual({ done: true });
    expect(buildFeed(input({ care, lastCheck: iso('2026-12-15T23:30:00') })).check).toEqual({ done: false });
  });
  it('discreet: no title of a reminder, no name of an item', () => {
    const f = buildFeed(input({ ...all, prefs: { show: ['next', 'stock'], look: 'auto', discreet: true } }));
    expect(f.next[0].title).toBe('Rendez-vous');
    expect(JSON.stringify(f)).not.toMatch(/Psychiatre|Aiguilles/);
  });
  it('a stock line names whom the item is for; discreet hides both', () => {
    const mamie = { ...pen, for: { id: 'pm', name: 'Mamie', color: '#4f7cdb' } };
    expect(buildFeed(input({ ...all, items: [mamie] })).stock[0].name).toBe(`${pen.name} · Mamie`);
    const hidden = buildFeed(input({ ...all, items: [mamie], prefs: { show: ['stock'], look: 'auto', discreet: true } }));
    expect(JSON.stringify(hidden.stock)).not.toMatch(/Mamie/);
  });
  it('ignores a damaged choice', () => {
    expect(buildFeed(input({ ...all, prefs: { show: 'x' } })).show).toContain('glucose');
    expect(buildFeed(input({ ...all, prefs: { show: ['stock', 'nope', 'stock'], look: 3 } }))).toMatchObject({ show: ['stock'], look: 'auto' });
  });
});
