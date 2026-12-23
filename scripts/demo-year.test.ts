import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanCosts } from '../lib/costs';
import { cleanDays } from '../lib/days';
import { cleanEmergency } from '../lib/emergency';
import { cleanMeeds, EMPTY_MEEDS, fold, history, keep } from '../lib/meeds';
import { cleanModes } from '../lib/modes';
import { cleanRx } from '../lib/prescriptions';
import { cleanVisits } from '../lib/visits';
import { type Input, recap } from '../lib/wrapped';
import { demoFriend, demoYear } from './demo-year';

beforeAll(() => vi.stubEnv('TZ', 'Europe/Paris'));
afterAll(() => vi.unstubAllEnvs());

const NOW = Date.parse('2026-12-23T14:00:00Z');
const year = () => demoYear(NOW, 'me-id');
const of = <T,>(rows: { store: string; data: unknown }[], store: string) => rows.filter((r) => r.store === store).map((r) => r.data as T);

describe('the made-up year', () => {
  it('holds a year of everything, within what a record and a device can hold', () => {
    const { records, messages } = year();
    const count = (s: string) => of(records, s).length;
    expect(count('entry')).toBeGreaterThan(3000);
    expect(count('track')).toBeGreaterThan(280);
    expect(count('move')).toBeGreaterThan(600);
    expect(count('move')).toBeLessThan(2000);
    expect(count('cgm')).toBeGreaterThan(8640);
    expect(messages.length).toBe(5);
    expect(new Set(records.map((r) => `${r.store}/${r.id}`)).size).toBe(records.length);
    for (const r of records) {
      expect(r.id.length).toBeLessThanOrEqual(100);
      expect(JSON.stringify(r.data).length).toBeLessThan(60_000);
      if (r.store !== 'settings') expect((r.data as { id: string }).id).toBe(r.id);
    }
    expect(JSON.stringify(records).length).toBeLessThan(3_000_000);
  });
  it('says nothing happened after now, nor anything that is not a number', () => {
    const { records } = year();
    for (const s of ['entry', 'track', 'cgm']) for (const x of of<{ at: string }>(records, s)) expect(Date.parse(x.at)).toBeLessThanOrEqual(NOW);
    for (const x of of<{ at: number }>(records, 'move')) expect(x.at).toBeLessThanOrEqual(NOW);
    expect(JSON.stringify(records)).not.toMatch(/NaN|"value":null|Invalid/);
    for (const i of of<{ qty: number }>(records, 'item')) expect(i.qty).toBeGreaterThanOrEqual(0);
  });
  it('is read whole by the app: nothing is dropped by its own checks', () => {
    const { records } = year();
    const s = Object.fromEntries(records.filter((r) => r.store === 'settings').map((r) => [r.id, JSON.parse(JSON.stringify(r.data))]));
    expect(cleanDays(s.days)).toEqual(s.days);
    expect(cleanRx(s.prescriptions)).toEqual(s.prescriptions.list);
    expect(cleanVisits(s.visits)).toEqual(s.visits.visits);
    expect(cleanCosts(s.costs.costs, NOW)?.length).toBe(s.costs.costs.length);
    expect(cleanModes(s.modes)).toEqual(s.modes);
    expect(cleanEmergency(s.emergency)).toEqual(s.emergency);
    expect(cleanMeeds(s.meeds).kept).toEqual(s.meeds.kept);
  });
  it('fills a whole look back, and meeds for every month', () => {
    const { records } = year();
    const get = <T,>(s: string) => of<T>(records, s);
    const days = records.find((r) => r.id === 'days')!.data as { closed: string[] };
    const h = { reminders: get('reminder'), moves: get('move'), entries: get('entry'), steps: get('step'), tracks: get('track'), closed: days.closed, now: NOW, actor: 'me-id' };
    const meeds = fold(keep(cleanMeeds((records.find((r) => r.id === 'meeds')!.data)) ?? EMPTY_MEEDS, history(h as never)), NOW);
    expect(JSON.stringify(meeds).length).toBeLessThan(40_000);
    const input = { ...h, meeds, goals: get('goal'), lists: get('list'), listEntries: get('listItem') } as Input;
    const r = recap(input, { kind: 'year', year: 2026 });
    expect(r.days).toBeGreaterThan(330);
    expect(r.cut).toBe(false);
    for (const part of [r.reminders, r.habit, r.goals, r.meals, r.workouts, r.week, r.lists, r.meeds]) expect(part).toBeTruthy();
    for (let month = 0; month < 12; month++) expect(recap(input, { kind: 'month', year: 2026, month }).meeds).toBeGreaterThan(20);
  });
  it('has highs and lows to look at', () => {
    const v = of<{ value: number }>(year().records, 'cgm').map((x) => x.value);
    const share = (ok: (n: number) => boolean) => v.filter(ok).length / v.length;
    expect(share((n) => n >= 70 && n <= 180)).toBeGreaterThan(0.6);
    expect(share((n) => n >= 70 && n <= 180)).toBeLessThan(0.88);
    expect(share((n) => n < 70)).toBeGreaterThan(0.01);
    expect(share((n) => n < 70)).toBeLessThan(0.1);
  });
  it('keeps the past the same when made again the next day', () => {
    const pick = (now: number) => of<{ id: string; at: string }>(demoYear(now, 'me-id').records, 'entry').filter((e) => e.at.startsWith('2026-09-10')).map((e) => e.id);
    expect(pick(NOW + 86_400_000)).toEqual(pick(NOW));
  });
  it('gives the friend a small space', () => {
    expect(demoFriend(NOW)).toHaveLength(4);
  });
});
