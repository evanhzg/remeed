import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Track } from './care';
import { DEFAULT_SETTINGS, type Entry } from './diabetes';
import type { Goal, Step } from './goals';
import type { List, ListItem } from './lists';
import { EMPTY_MEEDS, fold, keep, type Meeds } from './meeds';
import type { Reminder } from './reminders';
import type { Move } from './store';
import { activity, cardFor, FLOOR_DAYS, health, type Input, type MonthPeriod, parsePeriod, pastPeriods, periodDays, periodKey, periodQuery, recap, windows } from './wrapped';
import { healthPage, pagesOf, titleOf } from './wrappedPages';
import { wrappedEn, wrappedFr } from './wrappedText';

// Days are the person's own: Paris, with its two clock changes.
beforeAll(() => vi.stubEnv('TZ', 'Europe/Paris'));
afterAll(() => vi.unstubAllEnvs());

const at = (local: string) => new Date(local).getTime();
const iso = (local: string) => new Date(local).toISOString();
const pad = (n: number) => String(n).padStart(2, '0');
const nov = (n: number) => `2026-11-${pad(n)}`;
const NOVEMBER: MonthPeriod = { kind: 'month', year: 2026, month: 10 };

const input = (p: Partial<Input> = {}): Input => ({
  now: at('2026-12-03T10:00:00'),
  entries: [],
  tracks: [],
  reminders: [],
  moves: [],
  meeds: EMPTY_MEEDS,
  goals: [],
  steps: [],
  lists: [],
  listEntries: [],
  closed: [],
  actor: 'me',
  ...p,
});

const entry = (day: string, extra: Partial<Entry> = {}, time = '12:00'): Entry => ({ id: `e-${day}-${time}-${extra.note ?? ''}`, kind: 'carbs', value: 40, at: iso(`${day}T${time}:00`), ...extra });
const step = (id: string, goalId: string, day: string, extra: Partial<Step> = {}): Step => ({ id, goalId, title: `Étape ${id}`, kind: 'check', done: true, doneAt: at(`${day}T09:00:00`), createdAt: 0, updatedAt: 0, ...extra });
const goal = (id: string): Goal => ({ id, title: `Objectif ${id}`, accent: 'blue', createdAt: 0, updatedAt: 0 });
const item = (id: string, extra: Partial<ListItem>): ListItem => ({ id, listId: 'l', text: `Article ${id}`, done: false, createdAt: at('2026-11-02T10:00:00'), updatedAt: 0, ...extra });
const list: List = { id: 'l', name: 'Courses', kind: 'groceries', createdAt: 0, updatedAt: 0 };

describe('periods', () => {
  it('reads an address, and nothing else', () => {
    expect(parsePeriod({ month: '2026-11' })).toEqual(NOVEMBER);
    expect(parsePeriod({ year: '2026' })).toEqual({ kind: 'year', year: 2026 });
    for (const q of [{}, { month: '2026-13' }, { month: '2026-1' }, { month: 'x' }, { year: '26' }, { year: ['2026'] }]) expect(parsePeriod(q)).toBeNull();
    expect(periodQuery(NOVEMBER)).toBe('month=2026-11');
    expect(periodKey(NOVEMBER)).toBe('month:2026-11');
    expect(periodKey({ kind: 'year', year: 2026 })).toBe('year:2026');
  });
  it('ends each month on its last day', () => {
    expect(periodDays({ kind: 'month', year: 2028, month: 1 })).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodDays({ kind: 'month', year: 2026, month: 11 })).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});

describe('days with something noted', () => {
  it('cuts at local midnight, not at the clock of another place', () => {
    const r = recap(input({ entries: [entry('2026-10-31', {}, '23:59'), entry(nov(1), {}, '00:00'), entry(nov(30), {}, '23:59'), entry('2026-12-01', {}, '00:00')] }), NOVEMBER);
    expect(r.days).toBe(2);
    expect(r.meals?.count).toBe(2);
  });
  it('keeps one day per day across both clock changes', () => {
    const times = ['00:00', '01:30', '03:30', '23:59'];
    for (const [month, day] of [[2, '2026-03-29'], [9, '2026-10-25']] as const) {
      const r = recap(input({ entries: times.map((t) => entry(day, {}, t)) }), { kind: 'month', year: 2026, month });
      expect(r.days).toBe(1);
      expect(r.meals?.count).toBe(4);
    }
  });
  it('takes what was typed or done, not what arrived by itself', () => {
    const a = activity(
      input({
        entries: [entry(nov(1), { source: 'pump' }), entry(nov(2), { kind: 'insulin', auto: true })],
        moves: [{ id: 'm', itemId: 'i', delta: -1, reason: 'use', at: at(`${nov(3)}T10:00:00`), by: 'someone' }],
        steps: [step('s', 'g', nov(4), { doneBy: 'someone' })],
        listEntries: [item('a', { addedBy: 'someone', createdAt: at(`${nov(5)}T10:00:00`) })],
        // Later than now: not lived yet.
        closed: ['2026-12-24'],
      }),
    );
    expect([...a.days]).toEqual([]);
    expect(a.since).toBeNull();
  });
  it('shows nothing for an empty month', () => {
    const r = recap(input({ entries: [entry(nov(3))] }), { kind: 'month', year: 2026, month: 8 });
    expect(r.days).toBe(0);
    expect(pagesOf(r, wrappedFr)).toEqual([]);
    expect(recap(input(), NOVEMBER)).toMatchObject({ days: 0, since: null, cut: false, reminders: null, habit: null, goals: null, meals: null, workouts: null, week: null });
  });
});

describe('a period cut by the start of use', () => {
  const late = input({ entries: [entry(nov(12)), entry(nov(13))] });
  it('says since when', () => {
    const r = recap(late, NOVEMBER);
    expect(r).toMatchObject({ cut: true, since: nov(12), ongoing: false });
    expect(pagesOf(r, wrappedFr)[0].lines[0]).toBe('Vous notez depuis le 12 novembre : voici ce qu’il y a depuis ce jour-là.');
    expect(pagesOf(r, wrappedFr)[0].picture?.eyebrow).toBe('Novembre 2026, à partir du 12');
  });
  it('never presents a few weeks as a year', () => {
    const r = recap({ ...late, now: at('2026-12-27T10:00:00') }, { kind: 'year', year: 2026 });
    expect(titleOf(r, wrappedFr)).toBe('2026, depuis le 12 novembre');
    const [first] = pagesOf(r, wrappedFr);
    expect(first.lines).toContain(wrappedFr.notAYear);
    expect(first.picture?.eyebrow).toBe('Depuis le 12 novembre 2026');
    expect(titleOf(recap(input({ now: at('2027-01-02T10:00:00'), entries: [entry('2026-01-01')] }), { kind: 'year', year: 2026 }), wrappedFr)).toBe('Votre année 2026');
  });
  it('is not cut once noting began before it', () => {
    const r = recap(input({ entries: [entry('2026-09-01'), entry(nov(2))] }), NOVEMBER);
    expect(r.cut).toBe(false);
    expect(titleOf(r, wrappedFr)).toBe('Votre mois de novembre');
    expect(titleOf(recap(input({ entries: [entry('2026-03-01'), entry('2026-04-02')] }), { kind: 'month', year: 2026, month: 3 }), wrappedFr)).toBe('Votre mois d’avril');
  });
  it('writes the first of a month as French does', () => {
    expect(wrappedFr.sinceTitle(2026, '2026-12-01')).toBe('2026, depuis le 1er décembre');
  });
});

describe('the figures', () => {
  it('counts a reminder once a day, whatever remembered it', () => {
    const reminders: Reminder[] = [
      { id: 'p', kind: 'custom', title: 'Comprimé', time: '08:00', enabled: true, lastDone: iso(`${nov(3)}T08:00:00`) },
      { id: 'b', kind: 'basal', title: 'Insuline lente', time: '21:00', enabled: true },
    ];
    const kept: Record<string, string> = {};
    for (const n of [1, 2, 3]) kept[`r:p:${nov(n)}`] = nov(n);
    for (const n of [1, 2, 3, 4, 5]) kept[`r:b:${nov(n)}`] = nov(n);
    const moves: Move[] = [{ id: 'm', itemId: 'i', delta: -1, reason: 'use', reminderId: 'p', at: at(`${nov(2)}T08:00:00`) }];
    const r = recap(input({ reminders, moves, meeds: { spent: [], kept } }), NOVEMBER);
    expect(r.reminders).toEqual({ count: 8, partial: true });
    // Insulin stays out of the habit, even done more often.
    expect(r.habit).toEqual({ title: 'Comprimé', days: 3 });
    expect(recap(input({ now: at('2027-02-03T10:00:00'), reminders: [{ ...reminders[0], lastDone: '2027-01-03T08:00:00Z' }] }), { kind: 'month', year: 2027, month: 0 }).reminders).toEqual({ count: 1, partial: false });
  });
  it('counts goals seen through and steps, the person’s own', () => {
    const r = recap(
      input({
        goals: [goal('g'), goal('h')],
        steps: [step('1', 'g', nov(2)), step('2', 'g', nov(9)), step('3', 'h', nov(9)), step('4', 'h', nov(9), { done: false, doneAt: undefined }), step('5', 'h', nov(10), { doneBy: 'other' })],
      }),
      NOVEMBER,
    );
    expect(r.goals).toEqual({ steps: 3, finished: 1 });
  });
  it('counts ticks and workouts apart', () => {
    const session = { startedAt: at(`${nov(4)}T18:00:00`), endedAt: at(`${nov(4)}T18:30:00`), planned: 3, exercises: [] };
    const r = recap(
      input({ lists: [list, { ...list, id: 'w', kind: 'workout' }], listEntries: [item('a', { done: true, doneAt: at(`${nov(3)}T10:00:00`) }), item('b', {}), item('s', { listId: 'w', done: true, doneAt: session.startedAt, session })] }),
      NOVEMBER,
    );
    expect(r.lists).toBe(1);
    expect(r.workouts).toEqual({ count: 1, minutes: 30 });
  });
  it('names the usual meal only when it came back', () => {
    const r = recap(input({ entries: [entry(nov(1), { note: 'Pâtes' }), entry(nov(2), { note: 'pates' }), entry(nov(3), { note: 'Soupe' }), entry(nov(4))] }), NOVEMBER);
    expect(r.meals).toEqual({ count: 4, usual: { name: 'pates', count: 2 } });
  });
  it('picks the week with the most days closed, never one with a single day', () => {
    const r = recap(input({ closed: [nov(3), nov(9), nov(10), nov(11), nov(17), nov(18)] }), NOVEMBER);
    expect(r.week).toEqual({ from: nov(9), to: nov(15), closed: 3 });
    expect(recap(input({ closed: [nov(3), nov(10)] }), NOVEMBER).week).toBeNull();
    // A week across two months is cut at the month.
    expect(recap(input({ closed: [nov(30), nov(29), nov(28)] }), NOVEMBER).week).toMatchObject({ from: nov(23), closed: 2 });
    expect(recap(input({ closed: ['2026-10-31', '2026-11-01'], entries: [entry('2026-09-01')] }), NOVEMBER).week).toBeNull();
  });
  it('counts the meeds of the period, within the day’s limits', () => {
    const kept: Record<string, string> = { [`d:${nov(1)}`]: nov(1), 'c:x': nov(1), 'd:2026-10-01': '2026-10-01' };
    expect(recap(input({ meeds: { spent: [], kept } }), NOVEMBER).meeds).toBe(4);
  });
  it('takes a lot of data without freezing', () => {
    const entries = Array.from({ length: 60_000 }, (_, i) => entry(nov((i % 28) + 1), { id: String(i), note: `Repas ${i % 500}` }));
    const moves: Move[] = Array.from({ length: 2000 }, (_, i) => ({ id: String(i), itemId: 'i', delta: -1, reason: 'use' as const, at: at(`${nov((i % 28) + 1)}T08:00:00`), reminderId: `r${i % 20}` }));
    const listEntries = Array.from({ length: 5000 }, (_, i) => item(String(i), { done: true, doneAt: at(`${nov((i % 28) + 1)}T08:00:00`) }));
    const started = performance.now();
    const data = input({ entries, moves, listEntries, lists: [list], steps: Array.from({ length: 3000 }, (_, i) => step(String(i), `g${i % 100}`, nov(5))), goals: Array.from({ length: 100 }, (_, i) => goal(`g${i}`)) });
    const r = recap(data, NOVEMBER);
    expect(r.days).toBe(28);
    expect(r.meals?.count).toBe(60_000);
    expect(r.goals).toEqual({ steps: 3000, finished: 100 });
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('the card of Today', () => {
  const noted = (days: number[], month = '2026-11') => days.map((d) => entry(`${month}-${pad(d)}`));
  const five = noted([1, 2, 3, 4, 5]);
  it('shows the month before from the 1st to the 7th', () => {
    expect(windows(at('2026-12-01T00:00:00')).month).toEqual(NOVEMBER);
    expect(windows(at('2026-12-07T23:59:00')).month).toEqual(NOVEMBER);
    expect(windows(at('2026-12-08T00:00:00'))).toEqual({ year: null, month: null });
    expect(windows(at('2027-01-03T10:00:00'))).toEqual({ year: { kind: 'year', year: 2026 }, month: { kind: 'month', year: 2026, month: 11 } });
  });
  it('offers the year from 26 December to 15 January', () => {
    expect(windows(at('2026-12-25T23:59:00')).year).toBeNull();
    expect(windows(at('2026-12-26T00:00:00')).year).toEqual({ kind: 'year', year: 2026 });
    expect(windows(at('2027-01-15T23:59:00')).year).toEqual({ kind: 'year', year: 2026 });
    expect(windows(at('2027-01-16T00:00:00')).year).toBeNull();
  });
  it(`needs ${FLOOR_DAYS} days with something noted`, () => {
    expect(cardFor(input({ entries: noted([1, 2, 3, 4]) }), [])).toBeNull();
    expect(cardFor(input({ entries: five }), [])).toEqual({ year: null, month: NOVEMBER, keys: ['month:2026-11'] });
  });
  it('is gone once put away, and puts both away together', () => {
    expect(cardFor(input({ entries: five }), ['month:2026-11'])).toBeNull();
    const january = input({ now: at('2027-01-03T10:00:00'), entries: noted([1, 2, 3, 4, 5], '2026-12') });
    expect(cardFor(january, [])?.keys).toEqual(['year:2026', 'month:2026-12']);
    expect(cardFor(january, ['year:2026', 'month:2026-12'])).toBeNull();
    // The year put away in December leaves December's own card for January.
    expect(cardFor(january, ['year:2026'])).toMatchObject({ year: null, month: { month: 11 } });
  });
});

describe('looking back later', () => {
  it('lists finished months, and a year once its time has come', () => {
    const a = activity(input({ entries: [entry('2026-10-05'), entry(nov(2)), entry('2026-12-01')] }));
    expect(pastPeriods(a)).toEqual({ years: [], months: [NOVEMBER, { kind: 'month', year: 2026, month: 9 }], soon: 2026 });
    const later = activity(input({ now: at('2027-03-01T10:00:00'), entries: [entry('2026-12-01')] }));
    expect(pastPeriods(later)).toEqual({ years: [{ kind: 'year', year: 2026 }], months: [{ kind: 'month', year: 2026, month: 11 }], soon: null });
  });
});

describe('a shared picture', () => {
  const PRIVATE = ['Comprimé secret', 'Objectif secret', 'Étape secrète', 'Article secret', 'Liste secrète', 'Repas secret', 'Exercice secret', 'Prénom'];
  const everything = input({
    reminders: [{ id: 'p', kind: 'custom', title: PRIVATE[0], time: '08:00', enabled: true }],
    meeds: { spent: [], kept: Object.fromEntries([1, 2, 3, 4].map((n) => [`r:p:${nov(n)}`, nov(n)])) },
    goals: [{ ...goal('g'), title: PRIVATE[1] }],
    steps: [step('1', 'g', nov(2), { title: PRIVATE[2] })],
    lists: [{ ...list, name: PRIVATE[4] }],
    listEntries: [item('a', { text: PRIVATE[3], done: true, doneAt: at(`${nov(3)}T10:00:00`) }), item('s', { session: { startedAt: at(`${nov(4)}T18:00:00`), endedAt: at(`${nov(4)}T18:20:00`), planned: 1, exercises: [{ itemId: 'x', name: PRIVATE[6], sets: [] }] } })],
    entries: [entry(nov(1), { note: PRIVATE[5] }), entry(nov(2), { note: PRIVATE[5] })],
    closed: [nov(2), nov(3)],
  });
  it('says counts and neutral words only, while the screen may name things', () => {
    for (const w of [wrappedFr, wrappedEn]) {
      const pages = pagesOf(recap(everything, NOVEMBER), w);
      expect(pages.map((p) => p.id)).toEqual(['days', 'reminders', 'habit', 'goals', 'lists', 'meals', 'workouts', 'week', 'end']);
      expect(JSON.stringify(pages)).toContain(PRIVATE[0]);
      expect(JSON.stringify(pages)).toContain(PRIVATE[5]);
      const pictures = JSON.stringify(pages.map((p) => p.picture));
      for (const word of PRIVATE) expect(pictures).not.toContain(word);
      for (const p of pages) expect(Object.keys(p.picture!).sort()).toEqual(['big', 'eyebrow', 'label']);
    }
  });
});

describe('the measures', () => {
  const tracks: Track[] = [
    { id: 'c1', kind: 'check', at: iso(`${nov(2)}T20:00:00`), values: { mood: 2, pain: 6 } },
    { id: 'c2', kind: 'check', at: iso(`${nov(3)}T20:00:00`), values: { mood: 4 } },
    { id: 't', kind: 'phq9', at: iso(`${nov(3)}T21:00:00`), answers: [1, 1, 1, 1, 1, 1, 1, 1, 0] },
  ];
  const entries: Entry[] = [
    { id: 'g1', kind: 'glucose', at: iso(`${nov(2)}T08:00:00`), value: 110 },
    { id: 'g2', kind: 'glucose', at: iso(`${nov(2)}T12:00:00`), value: 250 },
    { id: 'i', kind: 'insulin', insulin: 'rapid', at: iso(`${nov(2)}T12:00:00`), value: 7 },
  ];
  const base = { now: at('2026-12-03T10:00:00'), entries, tracks, settings: DEFAULT_SETTINGS, diabetes: true, sensor: false };

  it('describes what was noted, and never a dose', () => {
    const h = health(base, NOVEMBER)!;
    // Two readings make no percentage (B1-07).
    expect(h).toMatchObject({ glucose: null, insulin: 1, mood: { avg: 3, days: 2 }, pain: { avg: 6, days: 1 }, tests: 1, sensorPartial: false });
    const page = healthPage(h, 'mg/dL', wrappedFr, String);
    const many = Array.from({ length: 10 }, (_, i): Entry => ({ ...entries[i % 2], id: `m${i}` }));
    expect(health({ ...base, entries: many }, NOVEMBER)!.glucose).toEqual({ tir: 50, avg: 180, count: 10 });
    expect(page.big).toBe('3');
    expect(page.picture).toBeUndefined();
    expect(JSON.stringify(page)).not.toContain('7 U');
    expect(page.lines).toEqual(['Humeur : 3 sur 5 en moyenne, notée 2 jours.', 'Douleur : 6 sur 10 en moyenne, notée 1 jour.', '1 saisie d’insuline.', '1 questionnaire rempli.']);
  });
  it('leaves glucose and insulin out without diabetes, and the page out with nothing', () => {
    const h = health({ ...base, diabetes: false }, NOVEMBER)!;
    expect(h).toMatchObject({ glucose: null, insulin: 0 });
    expect(healthPage(h, 'mg/dL', wrappedFr, String).big).toBe('3');
    expect(health({ ...base, entries: [], tracks: [] }, NOVEMBER)).toBeNull();
  });
  it('says when older sensor readings are gone', () => {
    expect(health({ ...base, sensor: true }, NOVEMBER)!.sensorPartial).toBe(true);
    expect(health({ ...base, sensor: true, now: at('2026-11-20T10:00:00') }, NOVEMBER)!.sensorPartial).toBe(false);
  });
});

describe('days that meeds have closed', () => {
  // Eight reminders a day (more than meeds count) for the whole year, without any other trace of them.
  const days = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));
  const all: Meeds = keep(EMPTY_MEEDS, days.flatMap((day, i) => Array.from({ length: 8 }, (_, k) => ({ key: `r:r${k}:${day}`, day })).filter((_, k) => k !== 7 || i % 2 === 0)));
  const now = at('2027-12-28T10:00:00');
  const reminders: Reminder[] = [{ id: 'r7', kind: 'custom', title: 'Marcher', enabled: true, time: '08:00' }];
  const closed = fold(all, now);
  it('give the same year and the same months as before', () => {
    expect(Object.keys(closed.kept).length).toBeLessThan(300);
    for (const p of [{ kind: 'year', year: 2027 }, { kind: 'month', year: 2027, month: 4 }, { kind: 'month', year: 2027, month: 10 }] as const) {
      const before = recap(input({ now, meeds: all, reminders }), p);
      expect(recap(input({ now, meeds: closed, reminders }), p)).toEqual(before);
      expect(before.reminders!.count).toBeGreaterThan(5 * before.days);
    }
  });
  it('do not count twice what the stock still remembers', () => {
    const moves: Move[] = days.slice(0, 200).map((day, i) => ({ id: `m${i}`, itemId: 'x', delta: -1, reason: 'use', reminderId: 'r0', at: at(`${day}T09:00:00`) }));
    const y = { kind: 'year', year: 2027 } as const;
    expect(recap(input({ now, meeds: closed, reminders, moves }), y).reminders).toEqual(recap(input({ now, meeds: all, reminders }), y).reminders);
  });
});
