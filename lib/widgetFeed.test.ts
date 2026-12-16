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
